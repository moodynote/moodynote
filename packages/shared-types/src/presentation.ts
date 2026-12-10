import { z } from 'zod';
import { boardIdSchema, userIdSchema, workspaceIdSchema } from './primitives.js';
import { effectiveAccessSchema } from './roles.js';

export const boardAccessSchema = effectiveAccessSchema.extend({ workspaceId: workspaceIdSchema });
export type BoardAccess = z.infer<typeof boardAccessSchema>;

export const presentRequestSchema = z.object({ type: z.literal('present'), on: z.boolean() });
export type PresentRequest = z.infer<typeof presentRequestSchema>;

/** Both null when nobody presents. */
export const presentationMessageSchema = z.object({
  type: z.literal('presentation'),
  workspaceId: workspaceIdSchema,
  presenterId: userIdSchema.nullable(),
  boardId: boardIdSchema.nullable(),
});
export type PresentationMessage = z.infer<typeof presentationMessageSchema>;

/** The server takes userId from the socket, never from a client message. */
export const movedMessageSchema = z.object({
  type: z.literal('moved'),
  userId: userIdSchema,
  boardId: boardIdSchema,
});
export type MovedMessage = z.infer<typeof movedMessageSchema>;
