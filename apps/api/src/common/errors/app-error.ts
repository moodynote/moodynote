import type { ErrorCode } from '@moodynote/shared-types';

export abstract class AppError extends Error {
  abstract readonly code: ErrorCode;
  abstract readonly status: number;

  readonly details: Record<string, unknown> | undefined;

  constructor(message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = new.target.name;
    this.details = details;
  }
}

export const isAppError = (error: unknown): error is AppError => error instanceof AppError;

export class InvalidCredentialsError extends AppError {
  readonly code = 'INVALID_CREDENTIALS';
  readonly status = 401;

  constructor() {
    // Unknown email and wrong password get one answer, so accounts cannot be enumerated.
    super('Email or password is incorrect');
  }
}

export class AuthenticationRequiredError extends AppError {
  readonly code = 'AUTHENTICATION_REQUIRED';
  readonly status = 401;

  constructor() {
    super('Authentication is required for this endpoint');
  }
}

export class TokenExpiredError extends AppError {
  readonly code = 'TOKEN_EXPIRED';
  readonly status = 401;

  constructor() {
    super('The token has expired');
  }
}

export class TokenInvalidError extends AppError {
  readonly code = 'TOKEN_INVALID';
  readonly status = 401;

  constructor() {
    super('The token is invalid');
  }
}

export class RefreshTokenReusedError extends AppError {
  readonly code = 'REFRESH_TOKEN_REUSED';
  readonly status = 401;

  constructor() {
    super('The session has been terminated because a refresh token was replayed');
  }
}

export class AccountInactiveError extends AppError {
  readonly code = 'ACCOUNT_INACTIVE';
  readonly status = 403;

  constructor() {
    // Only on an authenticated request: an anonymous caller would learn the account exists.
    super('This account has been deactivated');
  }
}

export class OidcNotConfiguredError extends AppError {
  readonly code = 'OIDC_NOT_CONFIGURED';
  readonly status = 404;

  constructor() {
    super('No provider is set up');
  }
}

export class RegistrationDisabledError extends AppError {
  readonly code = 'REGISTRATION_DISABLED';
  readonly status = 403;

  constructor() {
    super('Public registration is disabled on this instance');
  }
}

export class EmailAlreadyRegisteredError extends AppError {
  readonly code = 'EMAIL_ALREADY_REGISTERED';
  readonly status = 409;

  constructor() {
    super('An account with this email already exists');
  }
}

export class GlobalRoleInsufficientError extends AppError {
  readonly code = 'GLOBAL_ROLE_INSUFFICIENT';
  readonly status = 403;

  constructor(required: string, actual: string) {
    super(`This action requires the global role "${required}"`, { required, actual });
  }
}

export class ApiKeyScopeInsufficientError extends AppError {
  readonly code = 'API_KEY_SCOPE_INSUFFICIENT';
  readonly status = 403;

  constructor() {
    super('This key may only read');
  }
}

export class ApiKeyNotAllowedError extends AppError {
  readonly code = 'API_KEY_NOT_ALLOWED';
  readonly status = 403;

  constructor() {
    super('API keys cannot reach this; sign in instead');
  }
}

export class ApiKeysTooManyError extends AppError {
  readonly code = 'API_KEYS_TOO_MANY';
  readonly status = 409;

  constructor(max: number) {
    super(`At most ${String(max)} keys at once; revoke one first`, { max });
  }
}

export class WebhooksTooManyError extends AppError {
  readonly code = 'WEBHOOKS_TOO_MANY';
  readonly status = 409;

  constructor(max: number) {
    super(`At most ${String(max)} webhooks in a workspace; remove one first`, { max });
  }
}

export class WorkspaceRoleInsufficientError extends AppError {
  readonly code = 'WORKSPACE_ROLE_INSUFFICIENT';
  readonly status = 403;

  constructor(required: string, actual: string | null) {
    super(`This action requires the workspace role "${required}" or higher`, { required, actual });
  }
}

export class CommentAuthorOnlyError extends AppError {
  readonly code = 'COMMENT_AUTHOR_ONLY';
  readonly status = 403;

  constructor(commentId: string) {
    super('Only the author of a comment can do that', { commentId });
  }
}

export class NotFoundError extends AppError {
  readonly code: ErrorCode;
  readonly status = 404;

  constructor(code: ErrorCode, resource: string, id?: string) {
    super(`${resource} not found`, id === undefined ? undefined : { id });
    this.code = code;
  }
}

export class UserNotFoundError extends NotFoundError {
  constructor(id?: string) {
    super('USER_NOT_FOUND', 'User', id);
  }
}

export class WorkspaceNotFoundError extends NotFoundError {
  constructor(id?: string) {
    super('WORKSPACE_NOT_FOUND', 'Workspace', id);
  }
}

export class BoardNotFoundError extends NotFoundError {
  constructor(id?: string) {
    super('BOARD_NOT_FOUND', 'Board', id);
  }
}

export class GroupNotFoundError extends NotFoundError {
  constructor(id?: string) {
    super('GROUP_NOT_FOUND', 'Group', id);
  }
}

export class VersionKeeperOnlyError extends AppError {
  readonly code = 'VERSION_KEEPER_ONLY';
  readonly status = 403;

  constructor(versionId: string) {
    super('Only whoever kept that version, or an owner, can do that', { versionId });
  }
}

export class ShareLinkNotFoundError extends NotFoundError {
  constructor() {
    super('SHARE_LINK_NOT_FOUND', 'Shared link');
  }
}

export class ShareLinkPasswordError extends AppError {
  readonly code = 'SHARE_LINK_PASSWORD_REQUIRED';
  readonly status = 401;

  constructor() {
    super('This link needs its password');
  }
}

export class ShareLinkNotRevocableError extends AppError {
  readonly code = 'SHARE_LINK_NOT_REVOCABLE';
  readonly status = 403;

  constructor() {
    super('Only whoever made that link, an owner or an administrator can revoke it');
  }
}

export class CommentNotFoundError extends NotFoundError {
  constructor(id?: string) {
    super('COMMENT_NOT_FOUND', 'Comment', id);
  }
}

export class InviteNotFoundError extends NotFoundError {
  constructor(id?: string) {
    super('INVITE_NOT_FOUND', 'Invite', id);
  }
}

export class VersionNotFoundError extends NotFoundError {
  constructor(id?: string) {
    super('VERSION_NOT_FOUND', 'Version', id);
  }
}

export class InviteExpiredError extends AppError {
  readonly code = 'INVITE_EXPIRED';
  readonly status = 410;

  constructor() {
    super('The invite has expired');
  }
}

export class AssetNotFoundError extends NotFoundError {
  constructor(id?: string) {
    super('ASSET_NOT_FOUND', 'Asset', id);
  }
}

export class TemplateNotFoundError extends NotFoundError {
  constructor(id?: string) {
    super('TEMPLATE_NOT_FOUND', 'Template', id);
  }
}

export class TemplateEmptyError extends AppError {
  readonly code = 'VALIDATION_FAILED';
  readonly status = 400;

  constructor() {
    super('The template holds nothing a board can take');
  }
}

export class WorkspaceLastOwnerError extends AppError {
  readonly code = 'WORKSPACE_LAST_OWNER';
  readonly status = 409;

  constructor(workspaceIds: string[]) {
    super('Ownership must be transferred before this account can be removed', { workspaceIds });
  }
}

export class InstanceLastSuperAdminError extends AppError {
  readonly code = 'INSTANCE_LAST_SUPER_ADMIN';
  readonly status = 409;

  constructor() {
    super('The last super admin cannot be demoted, deactivated or deleted');
  }
}

export class SetupStepMismatchError extends AppError {
  readonly code = 'SETUP_STEP_MISMATCH';
  readonly status = 409;

  constructor(step: string, current: string | null) {
    super('The setup is not at this step', { step, current });
  }
}

export class SmtpNotConfiguredError extends AppError {
  readonly code = 'SMTP_NOT_CONFIGURED';
  readonly status = 409;

  constructor() {
    super('No mail server is set up');
  }
}

export class BoardRootImmutableError extends AppError {
  readonly code = 'BOARD_ROOT_IMMUTABLE';
  readonly status = 409;

  constructor(boardId: string) {
    super('The workspace canvas cannot be renamed or deleted on its own', { boardId });
  }
}

export class CommentNestingTooDeepError extends AppError {
  readonly code = 'COMMENT_NESTING_TOO_DEEP';
  readonly status = 409;

  constructor(parentCommentId: string) {
    super('A reply cannot be replied to; reply to its thread instead', { parentCommentId });
  }
}

export class EmailIncorrectError extends AppError {
  readonly code = 'EMAIL_INCORRECT';
  readonly status = 400;

  constructor() {
    super("That is not this account's email address");
  }
}

export class PasswordIncorrectError extends AppError {
  readonly code = 'PASSWORD_INCORRECT';
  readonly status = 400;

  constructor() {
    super('The current password is incorrect');
  }
}

export class RateLimitedError extends AppError {
  readonly code = 'RATE_LIMITED';
  readonly status = 429;

  constructor(readonly retryAfterSeconds: number) {
    super('Too many attempts. Try again later', { retryAfterSeconds });
  }
}

export class UploadTooLargeError extends AppError {
  readonly code = 'UPLOAD_TOO_LARGE';
  readonly status = 413;

  constructor(sizeBytes: number, limitBytes: number) {
    super('The uploaded file exceeds the configured limit', { sizeBytes, limitBytes });
  }
}

export class LinkUnreachableError extends AppError {
  readonly code = 'LINK_UNREACHABLE';
  readonly status = 502;

  constructor() {
    // Carries no reason, so a link preview cannot be used to scan the server's network.
    super('The page could not be read');
  }
}

export class UploadTypeNotAllowedError extends AppError {
  readonly code = 'UPLOAD_TYPE_NOT_ALLOWED';
  readonly status = 415;

  constructor() {
    // Does not name the sniffed type, which would make this a format oracle.
    super('The uploaded file is not an accepted image');
  }
}
