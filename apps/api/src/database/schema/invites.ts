import {
  GLOBAL_ROLES,
  WORKSPACE_ROLES,
  type GlobalRole,
  type WorkspaceRole,
} from '@moodynote/shared-types';
import { sql } from 'drizzle-orm';
import { check, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { createdAt, inList, primaryId } from './columns';
import { users } from './users';
import { workspaces } from './workspaces';

export const invites = pgTable(
  'invites',
  {
    id: primaryId(),
    email: text('email').notNull(),
    globalRole: text('global_role').$type<GlobalRole>().notNull(),
    // Hashed so that a database dump hands over no working link.
    tokenHash: text('token_hash').notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    invitedBy: uuid('invited_by').references(() => users.id, { onDelete: 'set null' }),
    workspaceId: uuid('workspace_id').references(() => workspaces.id, { onDelete: 'set null' }),
    workspaceRole: text('workspace_role').$type<WorkspaceRole>(),
    acceptedAt: timestamp('accepted_at', { withTimezone: true }),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex('invites_token_hash_unique').on(table.tokenHash),
    uniqueIndex('invites_email_waiting_unique')
      .on(table.email)
      .where(sql`${table.acceptedAt} is null`),
    check('invites_global_role_check', sql`${table.globalRole} in (${inList(GLOBAL_ROLES)})`),
    check(
      'invites_workspace_role_check',
      sql`${table.workspaceRole} is null or ${table.workspaceRole} in (${inList(WORKSPACE_ROLES)})`,
    ),
    check('invites_email_lowercase_check', sql`${table.email} = lower(${table.email})`),
  ],
);

export type InviteRow = typeof invites.$inferSelect;
