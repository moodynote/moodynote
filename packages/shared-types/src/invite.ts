import { z } from 'zod';
import { emailSchema, registerRequestSchema } from './auth.js';
import { inviteIdSchema, isoDateTimeSchema, workspaceIdSchema } from './primitives.js';
import { globalRoleSchema, workspaceRoleSchema } from './roles.js';

/** Counted from the last time the link was sent. */
export const INVITE_LIFETIME_DAYS = 7;

export const inviteTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{16,200}$/);

export const invitePath = (token: string): string => `/invite/${token}`;

export const inviteTokenOf = (pathname: string): string | null => {
  const match = /^\/invite\/([^/]+)\/?$/.exec(pathname);
  const token = match?.[1];
  return token !== undefined && inviteTokenSchema.safeParse(token).success ? token : null;
};

export const inviteWorkspaceSchema = z.object({
  id: workspaceIdSchema,
  role: workspaceRoleSchema,
});
export type InviteWorkspace = z.infer<typeof inviteWorkspaceSchema>;

export const adminInviteSchema = z.object({
  id: inviteIdSchema,
  email: emailSchema,
  globalRole: globalRoleSchema,
  // Null for an invite to the instance alone, and once its workspace is deleted.
  workspace: inviteWorkspaceSchema.extend({ name: z.string() }).nullable().default(null),
  // The latest sender's name; null once that account is gone.
  invitedBy: z.string().nullable(),
  expiresAt: isoDateTimeSchema,
});
export type AdminInvite = z.infer<typeof adminInviteSchema>;

export const inviteListSchema = z.object({ invites: z.array(adminInviteSchema) });
export type InviteList = z.infer<typeof inviteListSchema>;

export const adminInviteCreateSchema = z.object({
  email: emailSchema,
  globalRole: globalRoleSchema.default('member'),
  workspace: inviteWorkspaceSchema.optional(),
});
export type AdminInviteCreate = z.infer<typeof adminInviteCreateSchema>;

export const adminInviteUpdateSchema = z.object({ globalRole: globalRoleSchema });
export type AdminInviteUpdate = z.infer<typeof adminInviteUpdateSchema>;

/** Unavailable means no mail server is set up; failed means the mail server refused it. */
export const INVITE_DELIVERIES = ['sent', 'unavailable', 'failed'] as const;
export const inviteDeliverySchema = z.enum(INVITE_DELIVERIES);
export type InviteDelivery = z.infer<typeof inviteDeliverySchema>;

/** The only response with the link: only its hash is stored, and sending again makes a new one. */
export const inviteSentSchema = z.object({
  invite: adminInviteSchema,
  link: z.url(),
  delivery: inviteDeliverySchema,
});
export type InviteSent = z.infer<typeof inviteSentSchema>;

export const invitePreviewSchema = z.object({
  email: emailSchema,
  invitedBy: z.string().nullable(),
  expiresAt: isoDateTimeSchema,
});
export type InvitePreview = z.infer<typeof invitePreviewSchema>;

/** The email is the one the invite was sent to. */
export const inviteAcceptSchema = registerRequestSchema.omit({ email: true });
export type InviteAccept = z.infer<typeof inviteAcceptSchema>;
