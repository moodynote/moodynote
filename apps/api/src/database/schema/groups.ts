import { WORKSPACE_ROLES, type WorkspaceRole } from '@moodynote/shared-types';
import { sql } from 'drizzle-orm';
import { check, index, pgTable, primaryKey, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { createdAt, inList, primaryId } from './columns';
import { users } from './users';
import { workspaces } from './workspaces';

export const userGroups = pgTable(
  'user_groups',
  {
    id: primaryId(),
    name: text('name').notNull(),
    description: text('description'),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    createdAt: createdAt(),
  },
  (table) => [uniqueIndex('user_groups_name_unique').on(table.name)],
);

export const userGroupMembers = pgTable(
  'user_group_members',
  {
    groupId: uuid('group_id')
      .notNull()
      .references(() => userGroups.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ columns: [table.groupId, table.userId] }),
    index('user_group_members_user_idx').on(table.userId),
  ],
);

export const workspaceGroupAccess = pgTable(
  'workspace_group_access',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    groupId: uuid('group_id')
      .notNull()
      .references(() => userGroups.id, { onDelete: 'cascade' }),
    role: text('role').$type<WorkspaceRole>().notNull(),
    createdAt: createdAt(),
  },
  (table) => [
    primaryKey({ columns: [table.workspaceId, table.groupId] }),
    index('workspace_group_access_group_idx').on(table.groupId),
    check('workspace_group_access_role_check', sql`${table.role} in (${inList(WORKSPACE_ROLES)})`),
  ],
);

export type UserGroupRow = typeof userGroups.$inferSelect;
export type WorkspaceGroupAccessRow = typeof workspaceGroupAccess.$inferSelect;
