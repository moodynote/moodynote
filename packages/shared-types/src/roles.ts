import { z } from 'zod';
import { userIdSchema } from './primitives.js';

// Global and workspace roles are independent: owner means something different in each.
export const GLOBAL_ROLES = ['super_admin', 'owner', 'member'] as const;
export const globalRoleSchema = z.enum(GLOBAL_ROLES);
export type GlobalRole = z.infer<typeof globalRoleSchema>;

export const WORKSPACE_ROLES = ['viewer', 'commenter', 'editor', 'owner'] as const;
export const workspaceRoleSchema = z.enum(WORKSPACE_ROLES);
export type WorkspaceRole = z.infer<typeof workspaceRoleSchema>;

/** The SQL permission resolver mirrors this ordering. */
export const WORKSPACE_ROLE_RANK = {
  viewer: 0,
  commenter: 1,
  editor: 2,
  owner: 3,
} as const satisfies Record<WorkspaceRole, number>;

export const canCreateWorkspace = (role: GlobalRole): boolean =>
  role === 'super_admin' || role === 'owner';

export const hasWorkspaceRole = (actual: WorkspaceRole, required: WorkspaceRole): boolean =>
  WORKSPACE_ROLE_RANK[actual] >= WORKSPACE_ROLE_RANK[required];

/** The most permissive of the roles, or null when there is no access. */
export const resolveEffectiveRole = (roles: readonly WorkspaceRole[]): WorkspaceRole | null => {
  let mostPermissive: WorkspaceRole | null = null;
  for (const role of roles) {
    if (
      mostPermissive === null ||
      WORKSPACE_ROLE_RANK[role] > WORKSPACE_ROLE_RANK[mostPermissive]
    ) {
      mostPermissive = role;
    }
  }
  return mostPermissive;
};

export const roleSourceSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('direct'), role: workspaceRoleSchema }),
  z.object({
    type: z.literal('group'),
    role: workspaceRoleSchema,
    groupId: z.uuid(),
    groupName: z.string(),
  }),
  // A super admin who is not a member of the workspace.
  z.object({ type: z.literal('global_admin'), role: z.literal('owner') }),
]);
export type RoleSource = z.infer<typeof roleSourceSchema>;

export const effectiveAccessSchema = z.object({
  role: workspaceRoleSchema,
  sources: z.array(roleSourceSchema).min(1),
});
export type EffectiveAccess = z.infer<typeof effectiveAccessSchema>;

/** Sent by the API to the realtime service, which makes those users' sockets ask again. */
export const accessChangedSchema = z.object({
  userIds: z.array(userIdSchema).min(1).max(10_000),
});
export type AccessChanged = z.infer<typeof accessChangedSchema>;
