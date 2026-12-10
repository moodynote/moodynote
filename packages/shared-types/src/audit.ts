import { z } from 'zod';
import { isoDateTimeSchema, userIdSchema } from './primitives.js';

export const AUDIT_ACTIONS = [
  'auth.signed_in',
  'auth.sign_in_refused',
  'auth.password_changed',
  'auth.data_exported',
  'auth.account_deleted',
  'auth.api_key_created',
  'auth.api_key_revoked',
  'auth.oidc_linked',
  'user.created',
  'user.updated',
  'user.password_reset',
  'user.deleted',
  'user.restored',
  'user.anonymised',
  'invite.sent',
  'invite.resent',
  'invite.role_changed',
  'invite.revoked',
  'invite.accepted',
  'workspace.member_added',
  'workspace.member_role_changed',
  'workspace.member_removed',
  'workspace.group_added',
  'workspace.group_removed',
  'workspace.deleted',
  'group.created',
  'group.updated',
  'group.deleted',
  'group.member_added',
  'group.member_removed',
  'instance.settings_changed',
  'instance.email_changed',
  'instance.email_removed',
  'instance.oidc_changed',
  'instance.oidc_removed',
  'share.created',
  'share.revoked',
  'webhook.created',
  'webhook.updated',
  'webhook.deleted',
  'board.deleted',
  'board.restored',
  'board.purged',
  'workspace.restored',
  'workspace.purged',
] as const;
export const auditActionSchema = z.enum(AUDIT_ACTIONS);
export type AuditAction = z.infer<typeof auditActionSchema>;

export const AUDIT_TARGETS = [
  'user',
  'invite',
  'workspace',
  'group',
  'instance',
  'share',
  'board',
  'webhook',
] as const;
export type AuditTarget = (typeof AUDIT_TARGETS)[number];

export const auditEventSchema = z.object({
  id: z.uuid(),
  action: auditActionSchema,
  // Null for the system, and for a refused sign-in.
  actor: z.object({ id: userIdSchema, name: z.string() }).nullable(),
  targetType: z.enum(AUDIT_TARGETS).nullable(),
  targetId: z.string().nullable(),
  // Never a secret.
  metadata: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])),
  ipAddress: z.string().nullable(),
  createdAt: isoDateTimeSchema,
});
export type AuditEvent = z.infer<typeof auditEventSchema>;

export const AUDIT_TARGET_BY_METADATA_KEY = {
  userId: 'user',
  workspaceId: 'workspace',
  groupId: 'group',
  boardId: 'board',
  inviteId: 'invite',
} as const satisfies Record<string, AuditTarget>;
export type AuditNameableTarget =
  (typeof AUDIT_TARGET_BY_METADATA_KEY)[keyof typeof AUDIT_TARGET_BY_METADATA_KEY];

export const auditPageSchema = z.object({
  // Newest first.
  events: z.array(auditEventSchema),
  // Current names by id; an id whose thing was purged is missing.
  names: z.record(z.string(), z.string()).default({}),
  // Null on the last page.
  next: z.string().nullable(),
});
export type AuditPage = z.infer<typeof auditPageSchema>;

export const auditQuerySchema = z.object({
  actor: userIdSchema.optional(),
  action: auditActionSchema.optional(),
  // The next cursor of the previous page.
  before: z.string().max(200).optional(),
});
export type AuditQuery = z.infer<typeof auditQuerySchema>;

export const AUDIT_RETENTION_MIN_DAYS = 30;
export const AUDIT_RETENTION_MAX_DAYS = 365;
export const DEFAULT_AUDIT_RETENTION_DAYS = 90;
