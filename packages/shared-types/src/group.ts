import { z } from 'zod';
import {
  boardIdSchema,
  isoDateTimeSchema,
  userGroupIdSchema,
  userIdSchema,
  workspaceIdSchema,
} from './primitives.js';
import { workspaceRoleSchema } from './roles.js';

export const userGroupSchema = z.object({
  id: userGroupIdSchema,
  name: z.string().min(1).max(120),
  description: z.string().max(500).nullable(),
  memberCount: z.number().int().nonnegative(),
  createdAt: isoDateTimeSchema,
});
export type UserGroup = z.infer<typeof userGroupSchema>;

export const userGroupCreateSchema = z.object({
  name: z.string().min(1).max(120),
  description: z.string().max(500).nullable().default(null),
});
export type UserGroupCreate = z.infer<typeof userGroupCreateSchema>;

export const userGroupUpdateSchema = userGroupCreateSchema.partial();
export type UserGroupUpdate = z.infer<typeof userGroupUpdateSchema>;

export const userGroupMemberSchema = z.object({
  userId: userIdSchema,
  displayName: z.string(),
  email: z.email(),
  avatarUrl: z.string().startsWith('/').nullable(),
  addedAt: isoDateTimeSchema,
});
export type UserGroupMember = z.infer<typeof userGroupMemberSchema>;

export const userGroupMemberAddSchema = z.object({
  email: z.email().toLowerCase(),
});
export type UserGroupMemberAdd = z.infer<typeof userGroupMemberAddSchema>;

/** The email must belong to an existing account. */
export const workspaceMemberUpsertSchema = z.object({
  email: z.email().toLowerCase(),
  role: workspaceRoleSchema,
});
export type WorkspaceMemberUpsert = z.infer<typeof workspaceMemberUpsertSchema>;

export const workspaceMemberRoleUpdateSchema = z.object({
  role: workspaceRoleSchema,
});
export type WorkspaceMemberRoleUpdate = z.infer<typeof workspaceMemberRoleUpdateSchema>;

/** Answered per workspace, to its owners only: the instance has no global directory. */
export const memberCandidateSchema = z.object({
  userId: userIdSchema,
  displayName: z.string(),
  email: z.email(),
  avatarUrl: z.string().startsWith('/').nullable(),
});
export type MemberCandidate = z.infer<typeof memberCandidateSchema>;

export const memberCandidateQuerySchema = z.object({
  // Never empty, so the query cannot list every account.
  q: z.string().trim().min(1).max(120),
});

export const workspaceGroupAccessSchema = z.object({
  groupId: userGroupIdSchema,
  groupName: z.string(),
  memberCount: z.number().int().nonnegative(),
  role: workspaceRoleSchema,
  createdAt: isoDateTimeSchema,
});
export type WorkspaceGroupAccess = z.infer<typeof workspaceGroupAccessSchema>;

export const workspaceGroupAccessUpsertSchema = z.object({
  groupId: userGroupIdSchema,
  role: workspaceRoleSchema,
});
export type WorkspaceGroupAccessUpsert = z.infer<typeof workspaceGroupAccessUpsertSchema>;

export const workspaceAccessEntrySchema = z.object({
  userId: userIdSchema,
  displayName: z.string(),
  email: z.email(),
  avatarUrl: z.string().startsWith('/').nullable(),
  // The most permissive of the direct role and the group roles.
  role: workspaceRoleSchema,
  directRole: workspaceRoleSchema.nullable(),
  viaGroups: z.array(
    z.object({
      groupId: userGroupIdSchema,
      groupName: z.string(),
      role: workspaceRoleSchema,
    }),
  ),
});
export type WorkspaceAccessEntry = z.infer<typeof workspaceAccessEntrySchema>;

export const workspaceWithAccessSchema = z.object({
  id: workspaceIdSchema,
  name: z.string(),
  rootBoardId: boardIdSchema,
  // The root board's; null means the client derives one from the name.
  icon: z.string().min(1).max(64).nullable().default(null),
  // The root board's; null means the muted grey.
  iconColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .nullable()
    .default(null),
  // The requesting user's effective role.
  role: workspaceRoleSchema,
  createdAt: isoDateTimeSchema,
});
export type WorkspaceWithAccess = z.infer<typeof workspaceWithAccessSchema>;
