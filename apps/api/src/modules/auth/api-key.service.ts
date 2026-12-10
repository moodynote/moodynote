import {
  API_KEY_PREFIX,
  API_KEYS_MAX,
  newApiKeyId,
  type ApiKey,
  type ApiKeyCreate,
  type ApiKeyCreated,
  type ApiKeyScope,
  type GlobalRole,
  type UserId,
} from '@moodynote/shared-types';
import { Inject, Injectable } from '@nestjs/common';
import { and, count, desc, eq, isNull, lt, or, sql } from 'drizzle-orm';
import { createHash, randomBytes } from 'node:crypto';
import {
  ApiKeysTooManyError,
  NotFoundError,
  RateLimitedError,
} from '../../common/errors/app-error';
import { RateLimitService } from '../../common/rate-limit/rate-limit.service';
import { DATABASE, type Database } from '../../database/database.module';
import { apiKeys, users, type ApiKeyRow } from '../../database/schema';
import { AuditService } from '../audit/audit.service';

const KEY_RATE_LIMIT = { limit: 600, windowSeconds: 60 };

const VISIBLE_START_LENGTH = API_KEY_PREFIX.length + 4;

const hashOf = (secret: string): string => createHash('sha256').update(secret).digest('hex');

export type KeyHolder = {
  keyId: string;
  userId: UserId;
  globalRole: GlobalRole;
  scope: ApiKeyScope;
};

const toApiKey = (row: ApiKeyRow): ApiKey => ({
  id: row.id,
  name: row.name,
  scope: row.scope,
  start: row.start,
  lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
  createdAt: row.createdAt.toISOString(),
});

@Injectable()
export class ApiKeyService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly limiter: RateLimitService,
    private readonly audit: AuditService,
  ) {}

  async list(userId: UserId): Promise<ApiKey[]> {
    const rows = await this.db
      .select()
      .from(apiKeys)
      .where(and(eq(apiKeys.userId, userId), isNull(apiKeys.revokedAt)))
      .orderBy(desc(apiKeys.createdAt));
    return rows.map(toApiKey);
  }

  async create(userId: UserId, input: ApiKeyCreate): Promise<ApiKeyCreated> {
    const [liveKeys] = await this.db
      .select({ count: count() })
      .from(apiKeys)
      .where(and(eq(apiKeys.userId, userId), isNull(apiKeys.revokedAt)));
    if ((liveKeys?.count ?? 0) >= API_KEYS_MAX) throw new ApiKeysTooManyError(API_KEYS_MAX);

    const secret = `${API_KEY_PREFIX}${randomBytes(32).toString('base64url')}`;
    const [row] = await this.db
      .insert(apiKeys)
      .values({
        id: newApiKeyId(),
        userId,
        name: input.name,
        scope: input.scope,
        start: secret.slice(0, VISIBLE_START_LENGTH),
        keyHash: hashOf(secret),
      })
      .returning();
    if (row === undefined) throw new Error('Insert into api_keys returned no row');

    await this.audit.record('auth.api_key_created', {
      actorId: userId,
      targetType: 'user',
      targetId: userId,
      metadata: { name: input.name, scope: input.scope },
    });
    return { ...toApiKey(row), secret };
  }

  async revoke(userId: UserId, keyId: string): Promise<void> {
    const [row] = await this.db
      .update(apiKeys)
      .set({ revokedAt: new Date() })
      .where(and(eq(apiKeys.id, keyId), eq(apiKeys.userId, userId), isNull(apiKeys.revokedAt)))
      .returning({ name: apiKeys.name });
    if (row === undefined) throw new NotFoundError('API_KEY_NOT_FOUND', 'API key', keyId);

    await this.audit.record('auth.api_key_revoked', {
      actorId: userId,
      targetType: 'user',
      targetId: userId,
      metadata: { name: row.name },
    });
  }

  async revokeAllOf(userId: UserId): Promise<void> {
    await this.db
      .update(apiKeys)
      .set({ revokedAt: new Date() })
      .where(and(eq(apiKeys.userId, userId), isNull(apiKeys.revokedAt)));
  }

  // Null unless both the key and the person it acts as are live.
  async authenticate(secret: string): Promise<KeyHolder | null> {
    const [row] = await this.db
      .select({
        keyId: apiKeys.id,
        userId: apiKeys.userId,
        scope: apiKeys.scope,
        globalRole: users.globalRole,
      })
      .from(apiKeys)
      .innerJoin(
        users,
        and(eq(users.id, apiKeys.userId), isNull(users.deletedAt), eq(users.isActive, true)),
      )
      .where(and(eq(apiKeys.keyHash, hashOf(secret)), isNull(apiKeys.revokedAt)))
      .limit(1);
    if (row === undefined) return null;

    const verdict = await this.limiter.hit(`api-key:${row.keyId}`, KEY_RATE_LIMIT);
    if (!verdict.isAllowed) throw new RateLimitedError(verdict.retryAfterSeconds);

    // Not awaited: the last-use time is a convenience, not a gate.
    void this.db
      .update(apiKeys)
      .set({ lastUsedAt: new Date() })
      .where(
        and(
          eq(apiKeys.id, row.keyId),
          or(isNull(apiKeys.lastUsedAt), lt(apiKeys.lastUsedAt, sql`now() - interval '1 minute'`)),
        ),
      )
      .catch(() => undefined);

    return { ...row, userId: row.userId as UserId };
  }
}
