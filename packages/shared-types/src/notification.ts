import { z } from 'zod';
import {
  boardIdSchema,
  commentIdSchema,
  elementIdSchema,
  isoDateTimeSchema,
  notificationIdSchema,
  userIdSchema,
  workspaceIdSchema,
} from './primitives.js';
import { workspaceRoleSchema } from './roles.js';

export const NOTIFICATION_KINDS = ['mention', 'comment', 'workspace'] as const;
export const notificationKindSchema = z.enum(NOTIFICATION_KINDS);
export type NotificationKind = z.infer<typeof notificationKindSchema>;

export const NOTIFICATION_EXCERPT_LENGTH = 140;

const cardLocationSchema = z.object({
  workspaceId: workspaceIdSchema,
  boardId: boardIdSchema,
  // The title at writing time, shown once the board is gone.
  boardTitle: z.string(),
  elementId: elementIdSchema,
});

export const mentionNotificationSchema = cardLocationSchema.extend({
  kind: z.literal('mention'),
  source: z.enum(['note', 'comment']),
  // Null when unknown.
  actorId: userIdSchema.nullable(),
  commentId: commentIdSchema.nullable(),
  excerpt: z.string(),
});

/** Someone wrote in a thread you wrote in. */
export const commentNotificationSchema = cardLocationSchema.extend({
  kind: z.literal('comment'),
  actorId: userIdSchema,
  commentId: commentIdSchema,
  excerpt: z.string(),
});

export const workspaceNotificationSchema = z.object({
  kind: z.literal('workspace'),
  change: z.enum(['added', 'role']),
  actorId: userIdSchema.nullable(),
  workspaceId: workspaceIdSchema,
  workspaceName: z.string(),
  rootBoardId: boardIdSchema,
  role: workspaceRoleSchema,
});

export const notificationPayloadSchema = z.discriminatedUnion('kind', [
  mentionNotificationSchema,
  commentNotificationSchema,
  workspaceNotificationSchema,
]);
export type NotificationPayload = z.infer<typeof notificationPayloadSchema>;

export const notificationActorSchema = z.object({
  id: userIdSchema,
  name: z.string(),
  avatarUrl: z.string().startsWith('/').nullable(),
});
export type NotificationActor = z.infer<typeof notificationActorSchema>;

export const notificationSchema = z.object({
  id: notificationIdSchema,
  createdAt: isoDateTimeSchema,
  readAt: isoDateTimeSchema.nullable(),
  // Null when unknown, or when the account was removed.
  actor: notificationActorSchema.nullable(),
  // The current title, or the stored one once the board is gone.
  boardTitle: z.string().nullable(),
  payload: notificationPayloadSchema,
});
export type Notification = z.infer<typeof notificationSchema>;

export const notificationListSchema = z.object({
  items: z.array(notificationSchema),
  // Every unread notification, not only these items.
  unread: z.number().int().nonnegative(),
});
export type NotificationList = z.infer<typeof notificationListSchema>;

/** Sent by the API to the realtime service. */
export const notificationsChangedSchema = z.object({ userIds: z.array(userIdSchema).max(1000) });

export const notificationsChangedMessageSchema = z.object({
  type: z.literal('notifications-changed'),
});

export const notificationPath = (payload: NotificationPayload): string => {
  if (payload.kind === 'workspace') return `/w/${payload.workspaceId}/b/${payload.rootBoardId}`;
  // Ids are UUIDs, so they need no URL encoding.
  const commentsQuery =
    payload.kind === 'comment' || payload.source === 'comment' ? '&comments=1' : '';
  return `/w/${payload.workspaceId}/b/${payload.boardId}?focus=${payload.elementId}${commentsQuery}`;
};
