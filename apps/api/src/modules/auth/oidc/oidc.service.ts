import {
  displayNameSchema,
  emailSchema,
  personalNameSchema,
  type InviteId,
  type OidcRefusal,
  type UserId,
} from '@moodynote/shared-types';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { createHash, randomBytes } from 'node:crypto';
import { openSecret } from '../../../common/crypto/secret-box';
import { ENV } from '../../../config/config.module';
import type { Env } from '../../../config/env';
import type { OidcConfig, UserRow } from '../../../database/schema';
import { REDIS } from '../../../redis/redis.module';
import { AuditService } from '../../audit/audit.service';
import { InstanceRepository } from '../../instance/instance.repository';
import { acceptedMetadata } from '../../invite/invite-link';
import { InviteRepository } from '../../invite/invite.repository';
import { toCurrentUser, UserRepository } from '../../user/user.repository';
import type { AuthResult } from '../auth.service';
import { TokenService } from '../token.service';
import {
  IdTokenError,
  UnknownKeyError,
  verifyIdToken,
  type IdClaims,
  type PublishedKey,
} from './id-token';
import {
  discover,
  exchangeCode,
  ProviderError,
  publishedKeys,
  userinfo,
  type Discovery,
} from './provider-client';

export class OidcRefused extends Error {
  constructor(
    readonly reason: OidcRefusal,
    detail: string,
  ) {
    super(detail);
  }
}

export type ActiveProvider = {
  issuerUrl: string;
  clientId: string;
  clientSecret: string;
};

const STATE_TTL_SECONDS = 600;
const STATE_PREFIX = 'oidc:state:';

const SCOPES = 'openid email profile';

const PROVIDER_CACHE_MS = 60 * 60_000;
// For a token naming an unknown key, the keys are read again at most this often.
const MIN_EARLY_KEYS_REFRESH_MS = 60_000;

type PendingSignIn = { nonce: string; verifier: string; next: string };

// A path on this instance only, so a sign-in never ends on another site.
export const safeNext = (value: unknown): string =>
  typeof value === 'string' && /^\/(?![/\\])/.test(value) && value.length <= 2048 ? value : '/';

const randomToken = () => randomBytes(32).toString('base64url');

const trimmedText = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null;

const namesOf = (claims: IdClaims, email: string) => {
  const parsedFirstName = personalNameSchema.safeParse(
    trimmedText(claims.given_name)?.slice(0, 80) ?? null,
  );
  const parsedLastName = personalNameSchema.safeParse(
    trimmedText(claims.family_name)?.slice(0, 80) ?? null,
  );
  const firstName = parsedFirstName.success ? parsedFirstName.data : null;
  const lastName = parsedLastName.success ? parsedLastName.data : null;
  const fullName =
    trimmedText(claims.name) ??
    ([firstName, lastName].filter((part) => part !== null).join(' ') || null) ??
    trimmedText(claims.preferred_username) ??
    email.split('@')[0] ??
    email;
  const displayName = displayNameSchema.safeParse(fullName.slice(0, 100));
  return { displayName: displayName.success ? displayName.data : email, firstName, lastName };
};

@Injectable()
export class OidcService {
  private readonly logger = new Logger(OidcService.name);
  private discoveryCache: { issuer: string; document: Discovery; until: number } | null = null;
  private keysCache: { uri: string; keys: PublishedKey[]; at: number } | null = null;

  constructor(
    private readonly instance: InstanceRepository,
    private readonly users: UserRepository,
    private readonly invites: InviteRepository,
    private readonly tokens: TokenService,
    private readonly audit: AuditService,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(ENV) private readonly env: Env,
  ) {}

  redirectUrl(): string {
    return `${this.env.PUBLIC_URL.replace(/\/+$/, '')}/api/auth/oidc/callback`;
  }

  async start(next: string): Promise<string> {
    const provider = await this.activeProvider();
    const discovery = await this.discovery(provider.issuerUrl);
    const state = randomToken();
    const pending: PendingSignIn = {
      nonce: randomToken(),
      verifier: randomToken(),
      next: safeNext(next),
    };
    await this.redis.set(
      `${STATE_PREFIX}${state}`,
      JSON.stringify(pending),
      'EX',
      STATE_TTL_SECONDS,
    );

    const authorizationUrl = new URL(discovery.authorization_endpoint);
    authorizationUrl.searchParams.set('response_type', 'code');
    authorizationUrl.searchParams.set('client_id', provider.clientId);
    authorizationUrl.searchParams.set('redirect_uri', this.redirectUrl());
    authorizationUrl.searchParams.set('scope', SCOPES);
    authorizationUrl.searchParams.set('state', state);
    authorizationUrl.searchParams.set('nonce', pending.nonce);
    authorizationUrl.searchParams.set(
      'code_challenge',
      createHash('sha256').update(pending.verifier).digest('base64url'),
    );
    authorizationUrl.searchParams.set('code_challenge_method', 'S256');
    return authorizationUrl.toString();
  }

  async callback(query: {
    code?: unknown;
    state?: unknown;
    error?: unknown;
  }): Promise<{ result: AuthResult; next: string }> {
    const state = typeof query.state === 'string' ? query.state : '';
    const storedPending = state === '' ? null : await this.redis.getdel(`${STATE_PREFIX}${state}`);
    if (storedPending === null) {
      throw new OidcRefused('expired', 'No sign-in is waiting for this state');
    }
    const pending = JSON.parse(storedPending) as PendingSignIn;
    if (typeof query.error === 'string') {
      throw new OidcRefused('cancelled', `The provider answered ${query.error}`);
    }
    if (typeof query.code !== 'string' || query.code === '') {
      throw new OidcRefused('unavailable', 'The provider sent no code');
    }

    const provider = await this.activeProvider();
    const claims = await this.verifiedClaims(provider, query.code, pending);
    const user = await this.findOrCreateAccount(claims, `${claims.iss} ${claims.sub}`);
    return {
      result: {
        session: await this.tokens.startSession(user.id as UserId, user.globalRole),
        user: toCurrentUser(user),
      },
      next: pending.next,
    };
  }

  async fetchDiscovery(issuerUrl: string): Promise<Discovery> {
    return discover(issuerUrl);
  }

  private async activeProvider(): Promise<ActiveProvider> {
    const settings = await this.instance.getSettings();
    const config: OidcConfig | null = settings.oidcConfig;
    if (!settings.oidcEnabled || config === null) {
      throw new OidcRefused('unavailable', 'Sign-in through a provider is not switched on');
    }
    const clientSecret = openSecret(this.env.MOODYNOTE_SECRET_KEY, config.clientSecretEncrypted);
    if (clientSecret === null) {
      throw new OidcRefused('unavailable', 'The client secret was sealed under another key');
    }
    return {
      issuerUrl: config.issuerUrl,
      clientId: config.clientId,
      clientSecret,
    };
  }

  private async discovery(issuerUrl: string): Promise<Discovery> {
    const now = Date.now();
    if (this.discoveryCache?.issuer === issuerUrl && this.discoveryCache.until > now) {
      return this.discoveryCache.document;
    }
    try {
      const document = await discover(issuerUrl);
      this.discoveryCache = { issuer: issuerUrl, document, until: now + PROVIDER_CACHE_MS };
      return document;
    } catch (error) {
      throw this.toRefusal(error);
    }
  }

  private async providerKeys(
    discovery: Discovery,
    afterUnknownKey: boolean,
  ): Promise<PublishedKey[]> {
    const now = Date.now();
    const cached = this.keysCache;
    if (cached?.uri === discovery.jwks_uri) {
      const maxAgeMs = afterUnknownKey ? MIN_EARLY_KEYS_REFRESH_MS : PROVIDER_CACHE_MS;
      if (now - cached.at < maxAgeMs) return cached.keys;
    }
    const keys = await publishedKeys(discovery);
    this.keysCache = { uri: discovery.jwks_uri, keys, at: now };
    return keys;
  }

  private async verifiedClaims(provider: ActiveProvider, code: string, pending: PendingSignIn) {
    try {
      const discovery = await this.discovery(provider.issuerUrl);
      const tokens = await exchangeCode(discovery, {
        code,
        verifier: pending.verifier,
        redirectUri: this.redirectUrl(),
        clientId: provider.clientId,
        clientSecret: provider.clientSecret,
      });
      const expected = {
        issuer: discovery.issuer,
        clientId: provider.clientId,
        nonce: pending.nonce,
      };
      let claims: IdClaims;
      try {
        claims = verifyIdToken(tokens.id_token, {
          ...expected,
          keys: await this.providerKeys(discovery, false),
        });
      } catch (error) {
        if (!(error instanceof UnknownKeyError)) throw error;
        claims = verifyIdToken(tokens.id_token, {
          ...expected,
          keys: await this.providerKeys(discovery, true),
        });
      }

      if (claims.email === undefined && tokens.access_token !== undefined) {
        const userinfoClaims = await userinfo(discovery, tokens.access_token);
        if (userinfoClaims.sub === claims.sub) {
          claims = {
            ...claims,
            email: userinfoClaims.email,
            email_verified: userinfoClaims.email_verified,
            name: claims.name ?? userinfoClaims.name,
            given_name: claims.given_name ?? userinfoClaims.given_name,
            family_name: claims.family_name ?? userinfoClaims.family_name,
            preferred_username: claims.preferred_username ?? userinfoClaims.preferred_username,
          };
        }
      }
      return claims;
    } catch (error) {
      throw this.toRefusal(error);
    }
  }

  private async findOrCreateAccount(claims: IdClaims, identity: string): Promise<UserRow> {
    const linkedUser = await this.users.findByOidcSubject(identity);
    if (linkedUser !== null) return this.completeSignIn(linkedUser);

    const parsedEmail = emailSchema.safeParse(claims.email);
    if (!parsedEmail.success) {
      throw new OidcRefused('no_email', 'The provider gave no email address');
    }
    const email = parsedEmail.data;
    // An unverified address could be anyone's, so it neither links an account nor takes an invite.
    const isEmailVerified = claims.email_verified === true || claims.email_verified === 'true';

    const addressHolder = await this.users.findByEmail(email);
    if (addressHolder !== null) {
      if (!isEmailVerified) {
        throw new OidcRefused('unverified', 'The address has an account and is not verified');
      }
      if (!addressHolder.isActive) {
        throw new OidcRefused('inactive', 'The account is switched off');
      }
      const updated = await this.users.update(addressHolder.id as UserId, {
        oidcSubject: identity,
      });
      await this.audit.record('auth.oidc_linked', {
        actorId: addressHolder.id as UserId,
        targetType: 'user',
        targetId: addressHolder.id,
        metadata: { issuer: claims.iss, relinked: addressHolder.oidcSubject !== null },
      });
      return this.completeSignIn(updated ?? addressHolder);
    }

    const now = new Date();
    const invite = isEmailVerified ? await this.invites.findOpenFor(email, now) : null;
    const profile = {
      email,
      passwordHash: null,
      oidcSubject: identity,
      ...namesOf(claims, email),
      globalRole: invite?.globalRole ?? ('member' as const),
    };
    const accepted =
      invite === null ? null : await this.invites.accept(invite.id as InviteId, now, profile);
    const createdUser =
      accepted ?? (await this.users.create({ ...profile, globalRole: 'member' as const }));
    await this.audit.record('user.created', {
      actorId: createdUser.id as UserId,
      targetType: 'user',
      targetId: createdUser.id,
      metadata: { via: 'oidc', globalRole: createdUser.globalRole },
    });
    if (accepted !== null && invite !== null) {
      await this.audit.record('invite.accepted', {
        actorId: createdUser.id as UserId,
        targetType: 'user',
        targetId: createdUser.id,
        metadata: acceptedMetadata(invite),
      });
    }
    return createdUser;
  }

  private async completeSignIn(user: UserRow): Promise<UserRow> {
    if (!user.isActive) throw new OidcRefused('inactive', 'The account is switched off');
    await this.audit.record('auth.signed_in', {
      actorId: user.id as UserId,
      targetType: 'user',
      targetId: user.id,
      metadata: { via: 'oidc' },
    });
    return user;
  }

  private toRefusal(error: unknown): OidcRefused {
    if (error instanceof OidcRefused) return error;
    const detail = error instanceof Error ? error.message : String(error);
    if (!(error instanceof ProviderError) && !(error instanceof IdTokenError)) {
      this.logger.warn(`A sign-in through the provider failed: ${detail}`);
    }
    return new OidcRefused('unavailable', detail);
  }
}
