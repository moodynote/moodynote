import type { CommentBody } from '@moodynote/shared-types';
import { index, jsonb, pgTable, timestamp, uuid, type AnyPgColumn } from 'drizzle-orm/pg-core';
import { boards } from './boards';
import { createdAt, primaryId, updatedAt } from './columns';
import { users } from './users';

export const comments = pgTable(
  'comments',
  {
    id: primaryId(),
    boardId: uuid('board_id')
      .notNull()
      .references(() => boards.id, { onDelete: 'cascade' }),
    // No foreign key: rebuilding the board_elements projection would cascade the comments away.
    elementId: uuid('element_id').notNull(),
    authorId: uuid('author_id')
      .notNull()
      .references(() => users.id),
    richText: jsonb('rich_text').$type<CommentBody>().notNull(),
    parentCommentId: uuid('parent_comment_id').references((): AnyPgColumn => comments.id, {
      onDelete: 'cascade',
    }),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    resolvedBy: uuid('resolved_by').references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (table) => [
    index('comments_board_idx').on(table.boardId),
    index('comments_parent_idx').on(table.parentCommentId),
  ],
);

export type CommentRow = typeof comments.$inferSelect;
