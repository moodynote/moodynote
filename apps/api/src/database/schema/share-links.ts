import { sql } from 'drizzle-orm';
import { index, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { boards } from './boards';
import { createdAt, primaryId } from './columns';
import { users } from './users';

export const shareLinks = pgTable(
  'share_links',
  {
    id: primaryId(),
    boardId: uuid('board_id')
      .notNull()
      .references(() => boards.id, { onDelete: 'cascade' }),
    token: text('token').notNull(),
    passwordHash: text('password_hash'),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex('share_links_token_unique').on(table.token),
    index('share_links_board_idx')
      .on(table.boardId)
      .where(sql`${table.revokedAt} is null`),
  ],
);

export type ShareLinkRow = typeof shareLinks.$inferSelect;
