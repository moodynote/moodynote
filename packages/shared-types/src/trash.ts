import { z } from 'zod';
import { elementTypeSchema, richTextSchema } from './element.js';
import {
  boardIdSchema,
  elementIdSchema,
  isoDateTimeSchema,
  userIdSchema,
  workspaceIdSchema,
} from './primitives.js';

// Null when who deleted it is unknown.
const deletedBySchema = z.object({ id: userIdSchema, name: z.string() }).nullable().default(null);

export const trashedBoardSchema = z.object({
  id: boardIdSchema,
  title: z.string(),
  icon: z.string().nullable(),
  iconColor: z.string().nullable(),
  // Titles of the boards above it, nearest last, the root board left out.
  path: z.array(z.string()).default([]),
  // Null while the board has no pictures.
  thumbnailVersion: z.number().int().nullable().default(null),
  // This board and every board deleted with it.
  boardCount: z.number().int().min(1),
  deletedBy: deletedBySchema,
  deletedAt: isoDateTimeSchema,
  goesAt: isoDateTimeSchema,
});
export type TrashedBoard = z.infer<typeof trashedBoardSchema>;

export const trashedWorkspaceSchema = z.object({
  id: workspaceIdSchema,
  name: z.string(),
  boardCount: z.number().int().min(0),
  deletedBy: deletedBySchema,
  deletedAt: isoDateTimeSchema,
  goesAt: isoDateTimeSchema,
});
export type TrashedWorkspace = z.infer<typeof trashedWorkspaceSchema>;

export const trashedCardSchema = z.object({
  id: elementIdSchema,
  type: elementTypeSchema,
  // A frame; when set, x and y are relative to it.
  parentElementId: elementIdSchema.nullable(),
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
  rotation: z.number(),
  locked: z.boolean(),
  tags: z.array(z.string()),
  data: z.record(z.string(), z.unknown()),
  content: richTextSchema.nullable(),
  label: z.string(),
  // A portal's board, trashed along with it.
  linkedBoardId: boardIdSchema.nullable(),
  // Cards deleted together share this value.
  deletedAt: isoDateTimeSchema,
  goesAt: isoDateTimeSchema,
});
export type TrashedCard = z.infer<typeof trashedCardSchema>;

export const cardPurgeSchema = z.object({
  ids: z.array(elementIdSchema).min(1).max(500),
});
export type CardPurge = z.infer<typeof cardPurgeSchema>;
