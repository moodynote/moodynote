import {
  WEBHOOK_EVENTS,
  WEBHOOK_FORMATS,
  WEBHOOK_STATES,
  type WebhookEvent,
  type WebhookFormat,
  type WebhookState,
} from '@moodynote/shared-types';
import { sql } from 'drizzle-orm';
import { check, index, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { createdAt, inList, primaryId } from './columns';
import { users } from './users';
import { workspaces } from './workspaces';

export const webhooks = pgTable(
  'webhooks',
  {
    id: primaryId(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    // Sealed: a Discord or Slack address is itself a credential.
    urlSealed: text('url_sealed').notNull(),
    host: text('host').notNull(),
    format: text('format').$type<WebhookFormat>().notNull(),
    // Null for a Discord or Slack webhook, which takes no signature.
    secretSealed: text('secret_sealed'),
    events: text('events').array().$type<WebhookEvent[]>().notNull(),
    state: text('state').$type<WebhookState>().notNull().default('active'),
    failures: integer('failures').notNull().default(0),
    lastError: text('last_error'),
    lastDeliveredAt: timestamp('last_delivered_at', { withTimezone: true }),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: createdAt(),
  },
  (table) => [
    index('webhooks_workspace_idx').on(table.workspaceId),
    check('webhooks_format_check', sql`${table.format} in (${inList(WEBHOOK_FORMATS)})`),
    check('webhooks_state_check', sql`${table.state} in (${inList(WEBHOOK_STATES)})`),
    check(
      'webhooks_events_check',
      sql`cardinality(${table.events}) > 0 and ${table.events} <@ array[${inList(WEBHOOK_EVENTS)}]::text[]`,
    ),
  ],
);

export type WebhookRow = typeof webhooks.$inferSelect;
