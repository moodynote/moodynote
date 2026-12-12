import { z } from 'zod';

/** The code is the contract clients switch on; the message is a developer fallback that may change. */
export const ERROR_CODES = [
  'INVALID_CREDENTIALS',
  'ACCOUNT_INACTIVE',
  'TOKEN_EXPIRED',
  'TOKEN_INVALID',
  'REFRESH_TOKEN_REUSED',
  'REGISTRATION_DISABLED',
  'EMAIL_ALREADY_REGISTERED',

  'AUTHENTICATION_REQUIRED',
  'GLOBAL_ROLE_INSUFFICIENT',
  'WORKSPACE_ROLE_INSUFFICIENT',
  'COMMENT_AUTHOR_ONLY',
  'VERSION_KEEPER_ONLY',
  'SHARE_LINK_NOT_REVOCABLE',
  'API_KEY_SCOPE_INSUFFICIENT',
  'API_KEY_NOT_ALLOWED',
  'API_KEYS_TOO_MANY',
  'WEBHOOKS_TOO_MANY',

  'USER_NOT_FOUND',
  'WORKSPACE_NOT_FOUND',
  'BOARD_NOT_FOUND',
  'ELEMENT_NOT_FOUND',
  'COMMENT_NOT_FOUND',
  'GROUP_NOT_FOUND',
  'ASSET_NOT_FOUND',
  'SHARE_LINK_NOT_FOUND',
  'API_KEY_NOT_FOUND',
  'WEBHOOK_NOT_FOUND',
  'TEMPLATE_NOT_FOUND',
  'SHARE_LINK_EXPIRED',
  'SHARE_LINK_PASSWORD_REQUIRED',
  'INVITE_NOT_FOUND',
  'OIDC_NOT_CONFIGURED',
  'INVITE_EXPIRED',
  'VERSION_NOT_FOUND',

  'WORKSPACE_LAST_OWNER',
  'INSTANCE_LAST_SUPER_ADMIN',
  'BOARD_CYCLE_DETECTED',
  'BOARD_ROOT_IMMUTABLE',
  'PASSWORD_INCORRECT',
  'EMAIL_INCORRECT',
  'COMMENT_NESTING_TOO_DEEP',
  'UPLOAD_TOO_LARGE',
  'UPLOAD_TYPE_NOT_ALLOWED',
  'STORAGE_QUOTA_EXCEEDED',
  'LINK_UNREACHABLE',
  'SETUP_STEP_MISMATCH',
  'SMTP_NOT_CONFIGURED',

  'ROUTE_NOT_FOUND',
  'VALIDATION_FAILED',
  'RATE_LIMITED',
  'INTERNAL_ERROR',
] as const;

export const errorCodeSchema = z.enum(ERROR_CODES);
export type ErrorCode = z.infer<typeof errorCodeSchema>;

export const apiErrorSchema = z.object({
  error: z.object({
    code: errorCodeSchema,
    message: z.string(),
    details: z.record(z.string(), z.unknown()).optional(),
    // Present on INTERNAL_ERROR, to look up in the logs.
    correlationId: z.string().optional(),
  }),
});
export type ApiError = z.infer<typeof apiErrorSchema>;
