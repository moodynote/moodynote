import { uuidv7 } from 'uuidv7';
import { z } from 'zod';

// Element ids are made on the client, so an offline client can create elements.
export const userIdSchema = z.uuid().brand<'UserId'>();
export const organizationIdSchema = z.uuid().brand<'OrganizationId'>();
export const workspaceIdSchema = z.uuid().brand<'WorkspaceId'>();
export const userGroupIdSchema = z.uuid().brand<'UserGroupId'>();
export const boardIdSchema = z.uuid().brand<'BoardId'>();
export const elementIdSchema = z.uuid().brand<'ElementId'>();
export const commentIdSchema = z.uuid().brand<'CommentId'>();
export const assetIdSchema = z.uuid().brand<'AssetId'>();
export const notificationIdSchema = z.uuid().brand<'NotificationId'>();
export const mentionIdSchema = z.uuid().brand<'MentionId'>();
export const inviteIdSchema = z.uuid().brand<'InviteId'>();
export const favoriteIdSchema = z.uuid().brand<'FavoriteId'>();
export const boardVersionIdSchema = z.uuid().brand<'BoardVersionId'>();
export const shareLinkIdSchema = z.uuid().brand<'ShareLinkId'>();
export const auditLogIdSchema = z.uuid().brand<'AuditLogId'>();

export type UserId = z.infer<typeof userIdSchema>;
export type OrganizationId = z.infer<typeof organizationIdSchema>;
export type WorkspaceId = z.infer<typeof workspaceIdSchema>;
export type UserGroupId = z.infer<typeof userGroupIdSchema>;
export type BoardId = z.infer<typeof boardIdSchema>;
export type ElementId = z.infer<typeof elementIdSchema>;
export type CommentId = z.infer<typeof commentIdSchema>;
export type AssetId = z.infer<typeof assetIdSchema>;
export type NotificationId = z.infer<typeof notificationIdSchema>;
export type MentionId = z.infer<typeof mentionIdSchema>;
export type InviteId = z.infer<typeof inviteIdSchema>;
export type FavoriteId = z.infer<typeof favoriteIdSchema>;
export type BoardVersionId = z.infer<typeof boardVersionIdSchema>;
export type ShareLinkId = z.infer<typeof shareLinkIdSchema>;
export type AuditLogId = z.infer<typeof auditLogIdSchema>;

// Not parsed: uuidv7() is always valid, and element creation is on the canvas's hot path.
export const newUserId = (): UserId => uuidv7() as UserId;
export const newOrganizationId = (): OrganizationId => uuidv7() as OrganizationId;
export const newWorkspaceId = (): WorkspaceId => uuidv7() as WorkspaceId;
export const newUserGroupId = (): UserGroupId => uuidv7() as UserGroupId;
export const newBoardId = (): BoardId => uuidv7() as BoardId;
export const newElementId = (): ElementId => uuidv7() as ElementId;
export const newCommentId = (): CommentId => uuidv7() as CommentId;
export const newAssetId = (): AssetId => uuidv7() as AssetId;
export const newNotificationId = (): NotificationId => uuidv7() as NotificationId;
export const newMentionId = (): MentionId => uuidv7() as MentionId;
export const newInviteId = (): InviteId => uuidv7() as InviteId;
export const newFavoriteId = (): FavoriteId => uuidv7() as FavoriteId;
export const newBoardVersionId = (): BoardVersionId => uuidv7() as BoardVersionId;
export const newShareLinkId = (): ShareLinkId => uuidv7() as ShareLinkId;
export const newAuditLogId = (): AuditLogId => uuidv7() as AuditLogId;
export const newApiKeyId = (): string => uuidv7();
export const newWebhookId = (): string => uuidv7();

export const isoDateTimeSchema = z.iso.datetime({ offset: true });
export type IsoDateTime = z.infer<typeof isoDateTimeSchema>;

export const hexColorSchema = z
  .string()
  .regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/);
export type HexColor = z.infer<typeof hexColorSchema>;

/** A TipTap document, not checked node by node: the editor's extensions define the node set. */
export const richTextDocumentSchema = z.looseObject({ type: z.literal('doc') });
export type RichTextDocument = z.infer<typeof richTextDocumentSchema>;

export const paginationSchema = z.object({
  limit: z.number().int().min(1).max(100).default(50),
  cursor: z.string().optional(),
});
export type Pagination = z.infer<typeof paginationSchema>;
