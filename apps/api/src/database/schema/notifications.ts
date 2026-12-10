import {
  EMAIL_MODES,
  NOTIFICATION_KINDS,
  type EmailMode,
  type NotificationKind,
  type NotificationPayload,
} from '@moodynote/shared-types';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { boards } from './boards';
import { createdAt, inList, primaryId } from './columns';
import { users } from './users';
import { workspaces } from './workspaces';

const MENTION_SOURCES = ['note', 'comment'] as const;

export const mentions = pgTable(
  'mentions',
  {
    id: primaryId(),
    sourceType: text('source_type').$type<(typeof MENTION_SOURCES)[number]>().notNull(),
    // No foreign key: a note is an element of the board document, not a row of its own.
    sourceId: uuid('source_id').notNull(),
    boardId: uuid('board_id')
      .notNull()
      .references(() => boards.id, { onDelete: 'cascade' }),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    mentionedUserId: uuid('mentioned_user_id').references(() => users.id, { onDelete: 'cascade' }),
    mentionedBoardId: uuid('mentioned_board_id').references(() => boards.id, {
      onDelete: 'cascade',
    }),
    createdAt: createdAt(),
  },
  (table) => [
    index('mentions_source_idx').on(table.sourceType, table.sourceId),
    index('mentions_board_idx').on(table.boardId),
    index('mentions_user_idx').on(table.mentionedUserId),
    check('mentions_source_type_check', sql`${table.sourceType} in (${inList(MENTION_SOURCES)})`),
    check(
      'mentions_one_target',
      sql`num_nonnulls(${table.mentionedUserId}, ${table.mentionedBoardId}) = 1`,
    ),
  ],
);

export type MentionRow = typeof mentions.$inferSelect;

export const notifications = pgTable(
  'notifications',
  {
    id: primaryId(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    type: text('type').$type<NotificationPayload['kind']>().notNull(),
    payload: jsonb('payload').$type<NotificationPayload>().notNull(),
    readAt: timestamp('read_at', { withTimezone: true }),
    // Also set when the email is skipped; null while it may still go.
    emailedAt: timestamp('emailed_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [
    index('notifications_user_idx').on(table.userId, table.createdAt),
    index('notifications_unsent_idx')
      .on(table.createdAt)
      .where(sql`${table.emailedAt} is null`),
    check('notifications_type_check', sql`${table.type} in (${inList(NOTIFICATION_KINDS)})`),
  ],
);

export type NotificationRow = typeof notifications.$inferSelect;

export const notificationPreferences = pgTable(
  'notification_preferences',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    eventType: text('event_type').$type<NotificationKind>().notNull(),
    inAppEnabled: boolean('in_app_enabled').notNull().default(true),
    emailMode: text('email_mode').$type<EmailMode>().notNull().default('off'),
    pushEnabled: boolean('push_enabled').notNull().default(true),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.eventType] }),
    check(
      'notification_preferences_event_type_check',
      sql`${table.eventType} in (${inList(NOTIFICATION_KINDS)})`,
    ),
    check(
      'notification_preferences_email_mode_check',
      sql`${table.emailMode} in (${inList(EMAIL_MODES)})`,
    ),
  ],
);

export type NotificationPreferenceRow = typeof notificationPreferences.$inferSelect;
