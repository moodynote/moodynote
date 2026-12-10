import { sql } from 'drizzle-orm';
import { check, pgTable, primaryKey, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { boards } from './boards';
import { createdAt, primaryId } from './columns';
import { users } from './users';
import { workspaces } from './workspaces';

export const userFavorites = pgTable(
  'user_favorites',
  {
    id: primaryId(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    boardId: uuid('board_id').references(() => boards.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id').references(() => workspaces.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex('user_favorites_board_unique')
      .on(table.userId, table.boardId)
      .where(sql`${table.boardId} is not null`),
    uniqueIndex('user_favorites_workspace_unique')
      .on(table.userId, table.workspaceId)
      .where(sql`${table.workspaceId} is not null`),
    check(
      'user_favorites_one_target',
      sql`num_nonnulls(${table.boardId}, ${table.workspaceId}) = 1`,
    ),
  ],
);

export const boardAccess = pgTable(
  'board_access',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    boardId: uuid('board_id')
      .notNull()
      .references(() => boards.id, { onDelete: 'cascade' }),
    lastOpenedAt: timestamp('last_opened_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.boardId] })],
);
