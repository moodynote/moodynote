import { z } from 'zod';
import { boardIdSchema, isoDateTimeSchema, workspaceIdSchema } from './primitives.js';

export const MAX_RECENT_BOARDS = 8;

export const boardShortcutSchema = z.object({
  boardId: boardIdSchema,
  title: z.string(),
  icon: z.string().nullable(),
  iconColor: z.string().nullable(),
  workspaceId: workspaceIdSchema,
  workspaceName: z.string(),
  isRoot: z.boolean(),
  // Titles of the boards above it, nearest last, the root board left out.
  path: z.array(z.string()).default([]),
  // Null while the board has no pictures.
  thumbnailVersion: z.number().int().nullable().default(null),
  // Null on a favourite never opened.
  openedAt: isoDateTimeSchema.nullable(),
});
export type BoardShortcut = z.infer<typeof boardShortcutSchema>;

/** Only what the user can still reach. */
export const shortcutsSchema = z.object({
  favoriteBoards: z.array(boardShortcutSchema),
  favoriteWorkspaceIds: z.array(workspaceIdSchema),
  // Newest first.
  recentBoards: z.array(boardShortcutSchema),
});
export type Shortcuts = z.infer<typeof shortcutsSchema>;
