import { JwtService } from '@nestjs/jwt';
import {
  RefreshTokenReusedError,
  TokenExpiredError,
  TokenInvalidError,
} from '../../common/errors/app-error';
import { TokenService } from './token.service';

const CLAIMS = { sub: 'user-1', sid: 'family-1', gr: 'member' } as never;

const service = (redis: object = {}) =>
  new TokenService(new JwtService({}), redis as never, { JWT_SECRET: 'a-test-secret' } as never);

const redisHolding = (
  record: object | null,
  {
    usedBy = null,
    recent = null,
    gone = false,
  }: { usedBy?: string | null; recent?: object | null; gone?: boolean } = {},
) => {
  const revoked: string[] = [];
  const pipeline = {
    srem: () => pipeline,
    set: () => pipeline,
    del: () => pipeline,
    exec: () => Promise.resolve([]),
  };
  const toJson = (value: object | null) => (value === null ? null : JSON.stringify(value));
  return {
    revoked,
    getdel: () => Promise.resolve(toJson(record)),
    get: (key: string) =>
      Promise.resolve(
        key.startsWith('rt:tok:')
          ? toJson(record)
          : key.startsWith('rt:grace:')
            ? toJson(recent)
            : key.startsWith('rt:used:')
              ? usedBy
              : null,
      ),
    exists: () => Promise.resolve(gone ? 1 : 0),
    srem: () => Promise.resolve(1),
    smembers: (key: string) => {
      revoked.push(key.replace('rt:fam:', ''));
      return Promise.resolve([]);
    },
    multi: () => pipeline,
  };
};

describe('TokenService', () => {
  it('reads back the claims it signed', () => {
    const tokens = service();

    expect(tokens.verifyAccessToken(tokens.signAccessToken(CLAIMS))).toMatchObject(CLAIMS);
    expect(tokens.verifyAssetToken(tokens.signAssetToken(CLAIMS))).toMatchObject(CLAIMS);
  });

  it('refuses an asset token presented as an access token', () => {
    const tokens = service();

    expect(() => tokens.verifyAccessToken(tokens.signAssetToken(CLAIMS))).toThrow(
      TokenInvalidError,
    );
  });

  it('refuses an access token presented as an asset cookie', () => {
    const tokens = service();

    expect(() => tokens.verifyAssetToken(tokens.signAccessToken(CLAIMS))).toThrow(
      TokenInvalidError,
    );
  });

  it('refuses a token signed with another secret', () => {
    const otherSecretTokens = new TokenService(
      new JwtService({}),
      {} as never,
      { JWT_SECRET: 'a-different-secret' } as never,
    );

    expect(() => service().verifyAssetToken(otherSecretTokens.signAssetToken(CLAIMS))).toThrow(
      TokenInvalidError,
    );
  });

  it('refuses anything that is not a token at all', () => {
    expect(() => service().verifyAssetToken('not-a-token')).toThrow(TokenInvalidError);
  });

  it('accepts a service token signed with the shared secret', () => {
    const serviceToken = new JwtService({}).sign(
      { sub: 'realtime' },
      { secret: 'a-test-secret', audience: 'service', expiresIn: 60 },
    );

    expect(service().verifyServiceToken(serviceToken)).toMatchObject({ sub: 'realtime' });
  });

  it("refuses a person's tokens on a service route, and a service token as a person", () => {
    const tokens = service();
    const serviceToken = new JwtService({}).sign(
      { sub: 'realtime' },
      { secret: 'a-test-secret', audience: 'service', expiresIn: 60 },
    );

    expect(() => tokens.verifyServiceToken(tokens.signAccessToken(CLAIMS))).toThrow(
      TokenInvalidError,
    );
    expect(() => tokens.verifyServiceToken(tokens.signAssetToken(CLAIMS))).toThrow(
      TokenInvalidError,
    );
    expect(() => tokens.verifyAccessToken(serviceToken)).toThrow(TokenInvalidError);
    expect(() => tokens.verifyAssetToken(serviceToken)).toThrow(TokenInvalidError);
  });
});

describe('consumeRefreshToken', () => {
  const past = Math.floor(Date.now() / 1000) - 60;
  const future = Math.floor(Date.now() / 1000) + 60;

  it('honours a live token', async () => {
    const redis = redisHolding({ familyId: 'family-1', userId: 'user-1', expiresAt: future });

    await expect(service(redis).consumeRefreshToken('the-token')).resolves.toMatchObject({
      familyId: 'family-1',
      userId: 'user-1',
    });
  });

  it('answers expired, not invalid, for a token dead of age', async () => {
    const redis = redisHolding({ familyId: 'family-1', userId: 'user-1', expiresAt: past });

    await expect(service(redis).consumeRefreshToken('the-token')).rejects.toBeInstanceOf(
      TokenExpiredError,
    );
  });

  it('still treats a record from before the field as live', async () => {
    const redis = redisHolding({ familyId: 'family-1', userId: 'user-1' });

    await expect(service(redis).consumeRefreshToken('the-token')).resolves.toMatchObject({
      userId: 'user-1',
    });
  });

  it('answers invalid for a token it has never seen', async () => {
    await expect(
      service(redisHolding(null)).consumeRefreshToken('the-token'),
    ).rejects.toBeInstanceOf(TokenInvalidError);
  });

  it('destroys the family when a consumed token is presented again', async () => {
    const redis = redisHolding(null, { usedBy: 'family-1' });

    await expect(service(redis).consumeRefreshToken('the-token')).rejects.toBeInstanceOf(
      RefreshTokenReusedError,
    );
    expect(redis.revoked).toEqual(['family-1']);
  });

  it('honours again a token used a moment ago, by a browser that never got the answer', async () => {
    const redis = redisHolding(null, {
      usedBy: 'family-1',
      recent: { familyId: 'family-1', userId: 'user-1', expiresAt: future },
    });

    await expect(service(redis).consumeRefreshToken('the-token')).resolves.toMatchObject({
      familyId: 'family-1',
      userId: 'user-1',
    });
    expect(redis.revoked).toEqual([]);
  });

  it('takes a token used a moment ago for a replay once its session has ended', async () => {
    const redis = redisHolding(null, {
      usedBy: 'family-1',
      recent: { familyId: 'family-1', userId: 'user-1', expiresAt: future },
      gone: true,
    });

    await expect(service(redis).consumeRefreshToken('the-token')).rejects.toBeInstanceOf(
      RefreshTokenReusedError,
    );
  });
});

describe('revokeByToken', () => {
  it('ends the session of a live token', async () => {
    const redis = redisHolding({ familyId: 'family-1', userId: 'user-1' });

    await service(redis).revokeByToken('the-token');

    expect(redis.revoked).toEqual(['family-1']);
  });

  it('ends the session of a token used a moment ago, which a browser that missed the answer holds', async () => {
    const redis = redisHolding(null, { recent: { familyId: 'family-1', userId: 'user-1' } });

    await service(redis).revokeByToken('the-token');

    expect(redis.revoked).toEqual(['family-1']);
  });

  it('does nothing for a token it does not know', async () => {
    const redis = redisHolding(null);

    await service(redis).revokeByToken('the-token');

    expect(redis.revoked).toEqual([]);
  });
});
