import { z } from 'zod';
import { assetIdSchema, isoDateTimeSchema, workspaceIdSchema } from './primitives.js';

export const linkPreviewRequestSchema = z.object({
  // Owns the stored pictures, and its role check decides whether the fetch is allowed.
  workspaceId: workspaceIdSchema,
  url: z.url().max(2048),
});
export type LinkPreviewRequest = z.infer<typeof linkPreviewRequestSchema>;

export const linkPreviewSchema = z.object({
  // After redirects, so it can differ from the requested URL.
  url: z.url(),
  title: z.string().nullable(),
  description: z.string().nullable(),
  siteName: z.string().nullable(),
  imageAssetId: assetIdSchema.nullable(),
  iconAssetId: assetIdSchema.nullable(),
  fetchedAt: isoDateTimeSchema,
});
export type LinkPreview = z.infer<typeof linkPreviewSchema>;
