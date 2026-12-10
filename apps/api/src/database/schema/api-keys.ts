import { API_KEY_SCOPES, type ApiKeyScope } from '@moodynote/shared-types';
import { sql } from 'drizzle-orm';
import { check, index, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { createdAt, inList, primaryId } from './columns';
import { users } from './users';

export const apiKeys = pgTable(
  'api_keys',
  {
    id: primaryId(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    start: text('start').notNull(),
    // A plain SHA-256 is enough: a key is 32 random bytes, so a slow hash would add only time.
    keyHash: text('key_hash').notNull(),
    scope: text('scope').$type<ApiKeyScope>().notNull(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    createdAt: createdAt(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (table) => [
    uniqueIndex('api_keys_hash_unique').on(table.keyHash),
    index('api_keys_user_idx').on(table.userId),
    check('api_keys_scope_check', sql`${table.scope} in (${inList(API_KEY_SCOPES)})`),
  ],
);

export type ApiKeyRow = typeof apiKeys.$inferSelect;
