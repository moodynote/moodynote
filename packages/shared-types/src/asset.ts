import { z } from 'zod';
import { assetIdSchema, isoDateTimeSchema, userIdSchema, workspaceIdSchema } from './primitives.js';

/** No SVG: a script inside one, served from the app's own origin, would be stored XSS. */
export const IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/avif',
  // For favicons. libvips cannot read ICO, so it gets no renditions.
  'image/x-icon',
] as const;

export const imageMimeTypeSchema = z.enum(IMAGE_MIME_TYPES);
export type ImageMimeType = z.infer<typeof imageMimeTypeSchema>;

/** Anything but a PDF is stored as octet-stream, so the browser saves it and never renders it. */
export const FILE_MIME_TYPES = ['application/pdf', 'application/octet-stream'] as const;
/** Uploaded videos are converted to MP4. */
export const VIDEO_MIME_TYPES = ['video/mp4'] as const;
export const assetMimeTypeSchema = z.enum([
  ...IMAGE_MIME_TYPES,
  ...FILE_MIME_TYPES,
  ...VIDEO_MIME_TYPES,
]);
export type AssetMimeType = z.infer<typeof assetMimeTypeSchema>;

export const MAX_IMAGE_BYTES = 25 * 1024 * 1024;

export const MAX_FILE_BYTES = 50 * 1024 * 1024;

export const MAX_VIDEO_BYTES = 1024 * 1024 * 1024;

// Narrowest first: variantWidthFor relies on the order.
export const IMAGE_VARIANT_WIDTHS = [320, 1024] as const;

/** The bytes of a rendition are always WebP. */
export const assetVariantSchema = z.object({
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  sizeBytes: z.number().int().nonnegative(),
});
export type AssetVariant = z.infer<typeof assetVariantSchema>;

export const assetMetadataSchema = z.object({
  width: z.number().int().positive().optional(),
  height: z.number().int().positive().optional(),
  // Narrowest first, as chooseVariant expects.
  variants: z.array(assetVariantSchema).optional(),
  // For a video, the variants are renditions of its cover picture.
  video: z
    .object({
      status: z.enum(['converting', 'ready', 'failed']),
      durationSeconds: z.number().nonnegative().nullable(),
    })
    .optional(),
});
export type AssetMetadata = z.infer<typeof assetMetadataSchema>;

// Snaps to a rung so a zoom step reuses the cached image instead of downloading it again.
// displayWidth is in device pixels; null means the original.
export const variantWidthFor = (displayWidth: number): number | null =>
  IMAGE_VARIANT_WIDTHS.find((width) => width >= displayWidth) ?? null;

// variants must be narrowest first. wantedWidth is in device pixels; null means the original.
export const chooseVariant = (
  variants: readonly AssetVariant[],
  wantedWidth: number | undefined,
): AssetVariant | null =>
  wantedWidth === undefined
    ? null
    : (variants.find((variant) => variant.width >= wantedWidth) ?? null);

export const assetSchema = z.object({
  id: assetIdSchema,
  // Also the dedup scope: a blob shared across workspaces would be readable from all of them.
  workspaceId: workspaceIdSchema,
  // Computed by the API from the bytes received, never taken from the client.
  sha256: z.string().length(64),
  mimeType: assetMimeTypeSchema,
  sizeBytes: z.number().int().nonnegative(),
  originalFilename: z.string().max(255).nullable(),
  metadata: assetMetadataSchema,
  createdBy: userIdSchema,
  createdAt: isoDateTimeSchema,
});
export type Asset = z.infer<typeof assetSchema>;

export const assetUploadQuerySchema = z.object({
  filename: z.string().min(1).max(255).optional(),
  // A fallback: the server stores the dimensions it measures itself.
  width: z.coerce.number().int().positive().max(100_000).optional(),
  height: z.coerce.number().int().positive().max(100_000).optional(),
});
export type AssetUploadQuery = z.infer<typeof assetUploadQuerySchema>;

/** A body, not a query, so the URL stays out of access logs. */
export const assetImportRequestSchema = z.object({
  workspaceId: workspaceIdSchema,
  url: z.url().max(2048),
});
export type AssetImportRequest = z.infer<typeof assetImportRequestSchema>;

export const assetReadQuerySchema = z.object({
  // Width in device pixels; absent asks for the original.
  w: z.coerce.number().int().positive().max(100_000).optional(),
  // The card's name: one asset can sit under several cards.
  name: z.string().min(1).max(255).optional(),
});

export const videoUploadQuerySchema = z.object({
  filename: z.string().min(1).max(255),
});

export const fileUploadQuerySchema = z.object({
  filename: z.string().min(1).max(255),
});
export type FileUploadQuery = z.infer<typeof fileUploadQuerySchema>;
export type AssetReadQuery = z.infer<typeof assetReadQuerySchema>;
