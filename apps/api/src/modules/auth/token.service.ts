import type { GlobalRole, UserId } from '@moodynote/shared-types';
import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type Redis from 'ioredis';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  RefreshTokenReusedError,
  TokenExpiredError,
  TokenInvalidError,
} from '../../common/errors/app-error';
import { ENV } from '../../config/config.module';
import type { Env } from '../../config/env';
import { REDIS } from '../../redis/redis.module';

export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_SECONDS = 30 * 24 * 60 * 60;

// How long past its validity a refresh token stays recognisable, so an aged-out session answers
// TOKEN_EXPIRED rather than TOKEN_INVALID. A dead token in this window grants nothing.
export const REFRESH_TOKEN_MEMORY_SECONDS = 60 * 24 * 60 * 60;

export const REFRESH_COOKIE_TTL_SECONDS = REFRESH_TOKEN_TTL_SECONDS + REFRESH_TOKEN_MEMORY_SECONDS;

// A browser that missed the answer to its refresh presents the same token again within moments;
// past this window, presenting it is a replay.
export const REFRESH_TOKEN_GRACE_SECONDS = 10;

// Short because verifying one consults no revocation; it is renewed with every session issued.
export const ASSET_TOKEN_TTL_SECONDS = 60 * 60;

// One secret signs every kind of token, so the audience keeps one kind from passing as another.
const ACCESS_AUDIENCE = 'access';
const ASSET_AUDIENCE = 'asset';
const SHARE_AUDIENCE = 'share';

export const SHARE_TOKEN_TTL_SECONDS = 6 * 60 * 60;

export type ShareTokenClaims = { link: string };

// The realtime service signs these with the same secret; the subject names the signing service.
export const SERVICE_AUDIENCE = 'service';

export type AccessTokenClaims = {
  /** User id. */
  sub: UserId;
  /** Session family id, shared by every refresh token descended from one login. */
  sid: string;
  /** Global role. */
  gr: GlobalRole;
};

export type AssetTokenClaims = AccessTokenClaims;

export type ServiceTokenClaims = {
  sub: string;
};

export type IssuedSession = {
  accessToken: string;
  expiresInSeconds: number;
  /** Plaintext; leaves the server only as an HttpOnly cookie. */
  refreshToken: string;
  familyId: string;
};

type StoredRefreshToken = {
  familyId: string;
  userId: UserId;
  /** Epoch seconds. When absent, the record's Redis TTL alone bounds it. */
  expiresAt?: number;
};

const tokenKey = (tokenHash: string) => `rt:tok:${tokenHash}`;
const usedTokenKey = (tokenHash: string) => `rt:used:${tokenHash}`;
const familyKey = (familyId: string) => `rt:fam:${familyId}`;
const recentlyUsedTokenKey = (tokenHash: string) => `rt:grace:${tokenHash}`;
// A family revoked moments ago, which no token in its grace window may revive.
const recentlyRevokedFamilyKey = (familyId: string) => `rt:gone:${familyId}`;
const userFamiliesKey = (userId: UserId) => `rt:user:${userId}`;

// SHA-256, not Argon2id: a slow KDF adds nothing to a 256-bit random token.
const hashToken = (token: string): string => createHash('sha256').update(token).digest('hex');

@Injectable()
export class TokenService {
  constructor(
    private readonly jwt: JwtService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(ENV) private readonly env: Env,
  ) {}

  // Workspace roles stay out of the token, so a demotion applies at once rather than at expiry.
  signAccessToken(claims: AccessTokenClaims): string {
    return this.jwt.sign(claims, {
      secret: this.env.JWT_SECRET,
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      audience: ACCESS_AUDIENCE,
    });
  }

  verifyAccessToken(token: string): AccessTokenClaims {
    return this.verify(token, ACCESS_AUDIENCE);
  }

  // A cookie credential for img elements, which cannot carry a header.
  signAssetToken(claims: AssetTokenClaims): string {
    return this.jwt.sign(claims, {
      secret: this.env.JWT_SECRET,
      expiresIn: ASSET_TOKEN_TTL_SECONDS,
      audience: ASSET_AUDIENCE,
    });
  }

  verifyAssetToken(token: string): AssetTokenClaims {
    return this.verify(token, ASSET_AUDIENCE);
  }

  signShareToken(claims: ShareTokenClaims): string {
    return this.jwt.sign(claims, {
      secret: this.env.JWT_SECRET,
      expiresIn: SHARE_TOKEN_TTL_SECONDS,
      audience: SHARE_AUDIENCE,
    });
  }

  verifyShareToken(token: string): ShareTokenClaims {
    return this.verify<ShareTokenClaims>(token, SHARE_AUDIENCE);
  }

  verifyServiceToken(token: string): ServiceTokenClaims {
    return this.verify<ServiceTokenClaims>(token, SERVICE_AUDIENCE);
  }

  private verify<Claims extends object = AccessTokenClaims>(
    token: string,
    audience: string,
  ): Claims {
    try {
      return this.jwt.verify<Claims>(token, { secret: this.env.JWT_SECRET, audience });
    } catch {
      throw new TokenInvalidError();
    }
  }

  async startSession(userId: UserId, globalRole: GlobalRole): Promise<IssuedSession> {
    const familyId = randomUUID();
    await this.redis
      .multi()
      .sadd(userFamiliesKey(userId), familyId)
      .expire(userFamiliesKey(userId), REFRESH_TOKEN_TTL_SECONDS)
      .exec();
    const refreshToken = await this.issueRefreshToken(userId, familyId);

    return {
      accessToken: this.signAccessToken({ sub: userId, sid: familyId, gr: globalRole }),
      expiresInSeconds: ACCESS_TOKEN_TTL_SECONDS,
      refreshToken,
      familyId,
    };
  }

  // Separate from issuing the replacement, so the caller can re-read the user in between.
  // GETDEL is atomic: of two requests carrying one token, only one consumes it.
  async consumeRefreshToken(refreshToken: string): Promise<StoredRefreshToken> {
    const presentedHash = hashToken(refreshToken);
    const storedJson = await this.redis.getdel(tokenKey(presentedHash));

    if (storedJson === null) {
      const recentJson = await this.redis.get(recentlyUsedTokenKey(presentedHash));
      if (recentJson !== null) {
        const stored = JSON.parse(recentJson) as StoredRefreshToken;
        if ((await this.redis.exists(recentlyRevokedFamilyKey(stored.familyId))) === 0) {
          return stored;
        }
      }

      // A used token presented again is a replay of a stolen one: the whole family goes.
      const familyId = await this.redis.get(usedTokenKey(presentedHash));
      if (familyId !== null) {
        await this.revokeFamily(familyId);
        throw new RefreshTokenReusedError();
      }
      throw new TokenInvalidError();
    }

    const stored = JSON.parse(storedJson) as StoredRefreshToken;

    // Expired, not unknown: nothing is revoked or marked used, since age is not an attack.
    if (stored.expiresAt !== undefined && stored.expiresAt <= Math.floor(Date.now() / 1000)) {
      await this.redis.srem(familyKey(stored.familyId), presentedHash);
      throw new TokenExpiredError();
    }

    await this.redis
      .multi()
      .srem(familyKey(stored.familyId), presentedHash)
      .set(usedTokenKey(presentedHash), stored.familyId, 'EX', REFRESH_TOKEN_TTL_SECONDS)
      .set(recentlyUsedTokenKey(presentedHash), storedJson, 'EX', REFRESH_TOKEN_GRACE_SECONDS)
      .exec();

    return stored;
  }

  async continueSession(
    userId: UserId,
    familyId: string,
    globalRole: GlobalRole,
  ): Promise<IssuedSession> {
    return {
      accessToken: this.signAccessToken({ sub: userId, sid: familyId, gr: globalRole }),
      expiresInSeconds: ACCESS_TOKEN_TTL_SECONDS,
      refreshToken: await this.issueRefreshToken(userId, familyId),
      familyId,
    };
  }

  async revokeByToken(refreshToken: string): Promise<void> {
    const presentedHash = hashToken(refreshToken);
    // A browser that missed the answer to its refresh signs out with the token it still has.
    const storedJson =
      (await this.redis.get(tokenKey(presentedHash))) ??
      (await this.redis.get(recentlyUsedTokenKey(presentedHash)));
    if (storedJson === null) return;

    const stored = JSON.parse(storedJson) as StoredRefreshToken;
    await this.revokeFamily(stored.familyId);
  }

  async revokeFamily(familyId: string): Promise<void> {
    const tokenHashes = await this.redis.smembers(familyKey(familyId));
    const pipeline = this.redis.multi();
    for (const tokenHash of tokenHashes) {
      pipeline.del(tokenKey(tokenHash));
    }
    pipeline.del(familyKey(familyId));
    pipeline.set(recentlyRevokedFamilyKey(familyId), '1', 'EX', REFRESH_TOKEN_GRACE_SECONDS);
    await pipeline.exec();
  }

  async isFamilyActive(familyId: string): Promise<boolean> {
    return (await this.redis.scard(familyKey(familyId))) > 0;
  }

  async revokeAllForUser(userId: UserId, exceptFamilyId?: string): Promise<void> {
    const familyIds = await this.redis.smembers(userFamiliesKey(userId));
    for (const familyId of familyIds) {
      if (familyId !== exceptFamilyId) await this.revokeFamily(familyId);
    }

    await this.redis.del(userFamiliesKey(userId));
    if (exceptFamilyId !== undefined) {
      await this.redis
        .multi()
        .sadd(userFamiliesKey(userId), exceptFamilyId)
        .expire(userFamiliesKey(userId), REFRESH_TOKEN_TTL_SECONDS)
        .exec();
    }
  }

  private async issueRefreshToken(userId: UserId, familyId: string): Promise<string> {
    // base64url survives a cookie value unescaped.
    const token = randomBytes(32).toString('base64url');
    const tokenHash = hashToken(token);
    const stored: StoredRefreshToken = {
      familyId,
      userId,
      expiresAt: Math.floor(Date.now() / 1000) + REFRESH_TOKEN_TTL_SECONDS,
    };

    await this.redis
      .multi()
      .set(tokenKey(tokenHash), JSON.stringify(stored), 'EX', REFRESH_COOKIE_TTL_SECONDS)
      .sadd(familyKey(familyId), tokenHash)
      .expire(familyKey(familyId), REFRESH_TOKEN_TTL_SECONDS)
      .exec();

    return token;
  }
}
