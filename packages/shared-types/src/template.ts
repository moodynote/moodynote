import { uuidv7 } from 'uuidv7';
import { z } from 'zod';
import { isoDateTimeSchema, workspaceIdSchema } from './primitives.js';

export const TEMPLATE_KINDS = ['board', 'frame'] as const;
export const templateKindSchema = z.enum(TEMPLATE_KINDS);
export type TemplateKind = z.infer<typeof templateKindSchema>;

/** In menu order. Built in code, never stored. */
export const SYSTEM_TEMPLATES = ['character', 'level', 'competitors', 'kanban'] as const;
export const systemTemplateSchema = z.enum(SYSTEM_TEMPLATES);
export type SystemTemplate = z.infer<typeof systemTemplateSchema>;

export const templateIdSchema = z.uuid().brand<'TemplateId'>();
export type TemplateId = z.infer<typeof templateIdSchema>;
export const newTemplateId = (): TemplateId => uuidv7() as TemplateId;

export const TEMPLATE_NAME_MAX = 200;

const templateNameSchema = z.string().trim().min(1).max(TEMPLATE_NAME_MAX);

export const boardTemplateSchema = z.object({
  id: templateIdSchema,
  workspaceId: workspaceIdSchema,
  name: z.string(),
  kind: templateKindSchema,
  createdAt: isoDateTimeSchema,
});
export type BoardTemplate = z.infer<typeof boardTemplateSchema>;

/** Query parameters; the body is the content as a Yjs update. */
export const boardTemplateCreateSchema = z.object({
  name: templateNameSchema,
  kind: templateKindSchema,
});
export type BoardTemplateCreate = z.infer<typeof boardTemplateCreateSchema>;

export const boardTemplateUpdateSchema = z.object({ name: templateNameSchema });
export type BoardTemplateUpdate = z.infer<typeof boardTemplateUpdateSchema>;

export const templateRefSchema = z.union([systemTemplateSchema, templateIdSchema]);
export type TemplateRef = z.infer<typeof templateRefSchema>;
