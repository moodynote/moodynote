import { z } from 'zod';
import {
  boardIdSchema,
  isoDateTimeSchema,
  organizationIdSchema,
  userIdSchema,
  workspaceIdSchema,
} from './primitives.js';
import { workspaceRoleSchema } from './roles.js';
import { tagsInputSchema, tagsSchema } from './tag.js';
import { systemTemplateSchema, templateRefSchema } from './template.js';

export const workspaceSchema = z.object({
  id: workspaceIdSchema,
  organizationId: organizationIdSchema,
  name: z.string().min(1).max(120),
  rootBoardId: boardIdSchema,
  // The root board's; null means the client derives one from the name.
  icon: z.string().min(1).max(64).nullable().default(null),
  // The root board's; null means the muted grey.
  iconColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .nullable()
    .default(null),
  createdBy: userIdSchema,
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type Workspace = z.infer<typeof workspaceSchema>;

export const workspaceRenameSchema = z.object({
  name: z.string().min(1).max(120),
});
export type WorkspaceRename = z.infer<typeof workspaceRenameSchema>;

export const workspaceCreateSchema = workspaceRenameSchema.extend({
  template: systemTemplateSchema.optional(),
});
export type WorkspaceCreate = z.infer<typeof workspaceCreateSchema>;

export const boardSchema = z.object({
  id: boardIdSchema,
  workspaceId: workspaceIdSchema,
  // Null only on the workspace's root board.
  parentBoardId: boardIdSchema.nullable(),
  title: z.string().min(1).max(200),
  // A Lucide icon name; null means every client derives the same one from the title.
  icon: z.string().min(1).max(64).nullable().default(null),
  // Null means the muted grey.
  iconColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .nullable()
    .default(null),
  // Null while the board has no pictures.
  thumbnailVersion: z.number().int().nullable().default(null),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
  tags: tagsSchema.default([]),
});
export type Board = z.infer<typeof boardSchema>;

/** The workspace comes from the parent board, so the two cannot disagree. */
export const boardCreateSchema = z.object({
  parentBoardId: boardIdSchema,
  title: z.string().min(1).max(200),
  template: templateRefSchema.optional(),
});
export type BoardCreate = z.infer<typeof boardCreateSchema>;

export const boardUpdateSchema = z
  .object({
    title: z.string().min(1).max(200),
    // Null derives the icon from the title again.
    icon: z.string().min(1).max(64).nullable(),
    // Null restores the muted grey.
    iconColor: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .nullable(),
    tags: tagsInputSchema,
  })
  .partial();
export type BoardUpdate = z.infer<typeof boardUpdateSchema>;

export const boardBreadcrumbEntrySchema = z.object({
  id: boardIdSchema,
  title: z.string(),
});
export type BoardBreadcrumbEntry = z.infer<typeof boardBreadcrumbEntrySchema>;

/** Counts the whole subtree, which the deletion takes with it. */
export const boardDeletionImpactSchema = z.object({
  boardCount: z.number().int().nonnegative(),
  elementCount: z.number().int().nonnegative(),
});
export type BoardDeletionImpact = z.infer<typeof boardDeletionImpactSchema>;

export const workspaceMemberSchema = z.object({
  userId: userIdSchema,
  displayName: z.string(),
  email: z.email(),
  role: workspaceRoleSchema,
  createdAt: isoDateTimeSchema,
});
export type WorkspaceMember = z.infer<typeof workspaceMemberSchema>;

/** Sent by the API to the realtime service, which tells the sockets on these boards. */
export const boardsChangedSchema = z.object({
  workspaceId: workspaceIdSchema,
  boardIds: z.array(boardIdSchema).min(1).max(10_000),
});
export type BoardsChanged = z.infer<typeof boardsChangedSchema>;

export const boardsChangedMessageSchema = z.object({
  type: z.literal('boards-changed'),
  workspaceId: workspaceIdSchema,
});
export type BoardsChangedMessage = z.infer<typeof boardsChangedMessageSchema>;

export const THUMBNAIL_THEMES = ['light', 'dark'] as const;
export const thumbnailThemeSchema = z.enum(THUMBNAIL_THEMES);
export type ThumbnailTheme = z.infer<typeof thumbnailThemeSchema>;

/** Pixels: a portal's 200 by 112 board units at twice the density. */
export const THUMBNAIL_SIZE = { width: 400, height: 224 } as const;

/** Of the upload, before it is resized. */
export const MAX_THUMBNAIL_BYTES = 2 * 1024 * 1024;
