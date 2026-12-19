import { z } from 'zod';
import { MAX_FILE_BYTES, MAX_IMAGE_BYTES, MAX_VIDEO_BYTES } from './asset.js';
import { DEFAULT_AUDIT_RETENTION_DAYS } from './audit.js';
import { emailSchema, passwordSchema } from './auth.js';
import { isoDateTimeSchema, userIdSchema } from './primitives.js';
import { globalRoleSchema } from './roles.js';

export const adminUserSchema = z.object({
  id: userIdSchema,
  email: emailSchema,
  displayName: z.string(),
  globalRole: globalRoleSchema,
  // Admin only, so a sign-in cannot tell a deactivated account from a wrong password.
  isActive: z.boolean(),
  hasPassword: z.boolean(),
  avatarUrl: z.string().startsWith('/').nullable(),
  // Null unless the account is deleted; it can be restored until then.
  deletionDueAt: isoDateTimeSchema.nullable(),
  createdAt: isoDateTimeSchema,
});
export type AdminUser = z.infer<typeof adminUserSchema>;

export const adminUserCreateSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  displayName: z.string().min(1).max(100),
  globalRole: globalRoleSchema.default('member'),
});
export type AdminUserCreate = z.infer<typeof adminUserCreateSchema>;

/** Email is left out on purpose: OIDC links and pending group memberships are keyed by it. */
export const adminUserUpdateSchema = z
  .object({
    displayName: z.string().min(1).max(100),
    globalRole: globalRoleSchema,
    isActive: z.boolean(),
  })
  .partial();
export type AdminUserUpdate = z.infer<typeof adminUserUpdateSchema>;

export const adminPasswordResetSchema = z.object({
  password: passwordSchema,
});
export type AdminPasswordReset = z.infer<typeof adminPasswordResetSchema>;

export const userListQuerySchema = z.object({
  // Matches email and display name, case-insensitively.
  search: z.string().max(320).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});
export type UserListQuery = z.infer<typeof userListQuerySchema>;

export const userListSchema = z.object({
  users: z.array(adminUserSchema),
  // Every match of the filter, not only this page.
  total: z.number().int().nonnegative(),
});
export type UserList = z.infer<typeof userListSchema>;

export const uploadLimitsSchema = z.object({
  imageBytes: z.number().int().positive(),
  videoBytes: z.number().int().positive(),
  fileBytes: z.number().int().positive(),
  // Null means no quota.
  workspaceQuotaBytes: z.number().int().positive().nullable(),
});
export type UploadLimits = z.infer<typeof uploadLimitsSchema>;

export const DEFAULT_UPLOAD_LIMITS: UploadLimits = {
  imageBytes: 20 * 1024 * 1024,
  videoBytes: MAX_VIDEO_BYTES,
  fileBytes: MAX_FILE_BYTES,
  workspaceQuotaBytes: null,
};

export const historySettingsSchema = z.object({
  restMinutes: z.number().int().min(1).max(60),
  busyMinutes: z.number().int().min(5).max(240),
  keepAllHours: z.number().int().min(1).max(168),
  keepDailyDays: z.number().int().min(0).max(365),
});
export type HistorySettings = z.infer<typeof historySettingsSchema>;

export const DEFAULT_HISTORY_SETTINGS: HistorySettings = {
  restMinutes: 5,
  busyMinutes: 30,
  keepAllHours: 24,
  keepDailyDays: 30,
};

export const DEFAULT_RETENTION_GRACE_PERIOD_DAYS = 30;

export const SETUP_STEPS = ['access', 'email', 'workspace', 'you'] as const;
export const setupStepSchema = z.enum(SETUP_STEPS);
export type SetupStep = z.infer<typeof setupStepSchema>;

export const setupAccessSchema = z.object({
  registrationEnabled: z.boolean(),
  oidcEnabled: z.boolean(),
});
export type SetupAccess = z.infer<typeof setupAccessSchema>;

export const setupEmailSchema = z.object({ postponed: z.boolean() });
export type SetupEmail = z.infer<typeof setupEmailSchema>;

/** OIDC and SMTP secrets are left out on purpose: they are encrypted at rest. */
export const instanceSettingsSchema = z.object({
  instanceName: z.string().min(1).max(80),
  registrationEnabled: z.boolean(),
  oidcEnabled: z.boolean(),
  oidcProviderName: z.string().nullable(),
  smtpConfigured: z.boolean(),
  uploadLimits: uploadLimitsSchema,
  retentionGracePeriodDays: z.number().int().min(1).max(365),
  history: historySettingsSchema.default(DEFAULT_HISTORY_SETTINGS),
  auditRetentionDays: z.number().int().min(30).max(365).default(DEFAULT_AUDIT_RETENTION_DAYS),
  telemetryEnabled: z.boolean(),
  // Null once the first run is over.
  setupStep: setupStepSchema.nullable().default(null),
  // Cleared once a mail server is saved.
  emailPostponed: z.boolean().default(false),
  updatedAt: isoDateTimeSchema,
});
export type InstanceSettings = z.infer<typeof instanceSettingsSchema>;

export const instanceSettingsUpdateSchema = z
  .object({
    instanceName: z.string().min(1).max(80),
    registrationEnabled: z.boolean(),
    uploadLimits: uploadLimitsSchema.extend({
      imageBytes: z.number().int().positive().max(MAX_IMAGE_BYTES),
    }),
    retentionGracePeriodDays: z.number().int().min(1).max(365),
    history: historySettingsSchema,
    auditRetentionDays: z.number().int().min(30).max(365),
    telemetryEnabled: z.boolean(),
  })
  .partial();
export type InstanceSettingsUpdate = z.infer<typeof instanceSettingsUpdateSchema>;
