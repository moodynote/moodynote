import { z } from 'zod';
import { boardVersionIdSchema, isoDateTimeSchema, userIdSchema } from './primitives.js';

export const VERSION_LABEL_MAX = 80;

export const boardVersionSchema = z.object({
  id: boardVersionIdSchema,
  label: z.string().nullable(),
  manual: z.boolean(),
  elementCount: z.number().int().nonnegative(),
  createdAt: isoDateTimeSchema,
  createdBy: z.object({ id: userIdSchema, name: z.string() }).nullable(),
});
export type BoardVersion = z.infer<typeof boardVersionSchema>;

export const boardVersionListSchema = z.object({ versions: z.array(boardVersionSchema) });
export type BoardVersionList = z.infer<typeof boardVersionListSchema>;

/** The body is the board's state. */
export const boardVersionCreateQuerySchema = z.object({
  label: z.string().trim().min(1).max(VERSION_LABEL_MAX).optional(),
});
export type BoardVersionCreateQuery = z.infer<typeof boardVersionCreateQuerySchema>;

/** An automatic version, once named, is kept from then on. */
export const boardVersionUpdateSchema = z.object({
  label: z.string().trim().min(1).max(VERSION_LABEL_MAX),
});
export type BoardVersionUpdate = z.infer<typeof boardVersionUpdateSchema>;
