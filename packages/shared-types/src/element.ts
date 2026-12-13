import { z } from 'zod';
import {
  assetIdSchema,
  boardIdSchema,
  elementIdSchema,
  hexColorSchema,
  isoDateTimeSchema,
} from './primitives.js';
import { tagsSchema } from './tag.js';

// The projected form of an element. The source of truth is the board's Yjs document.
export const ELEMENT_TYPES = [
  'note',
  'image',
  'video',
  'link',
  'file',
  'drawing',
  'arrow',
  'container',
  'frame',
  'color_swatch',
  'sticker',
] as const;
export const elementTypeSchema = z.enum(ELEMENT_TYPES);
export type ElementType = z.infer<typeof elementTypeSchema>;

/** The note's text is left out on purpose: it lives in the Yjs document as a Y.XmlFragment. */
export const noteDataSchema = z.object({
  variant: z.enum(['flat', 'sticky', 'checklist']),
  color: hexColorSchema,
});

export const imageDataSchema = z.object({
  // Null while the upload is in flight.
  assetId: assetIdSchema.nullable(),
  naturalWidth: z.number().int().positive().nullable(),
  naturalHeight: z.number().int().positive().nullable(),
  alt: z.string().max(500).nullable(),
});

export const videoDataSchema = z.discriminatedUnion('source', [
  z.object({
    source: z.literal('upload'),
    // Null while the upload is in flight.
    assetId: assetIdSchema.nullable(),
    durationSeconds: z.number().nonnegative().nullable(),
    title: z.string().max(255).nullable().default(null),
  }),
  z.object({
    source: z.literal('embed'),
    provider: z.enum(['youtube', 'vimeo']),
    videoId: z.string().min(1).max(64),
    url: z.url(),
    title: z.string().max(500).nullable(),
    // A stored copy, so the provider is not contacted until someone presses play.
    thumbnailAssetId: assetIdSchema.nullable(),
  }),
]);

export const linkDataSchema = z.object({
  url: z.url(),
  title: z.string().nullable(),
  description: z.string().nullable(),
  // A stored copy, so the linked site is never in img-src and never sees who views the board.
  // Null while it is fetched, and for good on a page that offers none.
  imageAssetId: assetIdSchema.nullable(),
  iconAssetId: assetIdSchema.nullable(),
  siteName: z.string().nullable(),
  fetchedAt: z.iso.datetime({ offset: true }).nullable(),
});

export const fileDataSchema = z.object({
  // Null while the upload is in flight.
  assetId: assetIdSchema.nullable(),
  filename: z.string().min(1),
  sizeBytes: z.number().int().nonnegative(),
  mimeType: z.string(),
});

export const DRAWING_TOOLS = [
  'pen',
  'marker',
  'highlighter',
  'rectangle',
  'ellipse',
  'line',
] as const;
export const drawingDataSchema = z.object({
  tool: z.enum(DRAWING_TOOLS),
  color: hexColorSchema,
  size: z.number().positive(),
  pressureFrom: z.enum(['device', 'velocity']),
  // Flat [x, y, pressure] triples relative to the element's origin, as perfect-freehand reads them.
  points: z.array(z.number()),
});

export const ARROW_ANCHORS = ['auto', 'top', 'bottom', 'left', 'right'] as const;
export const arrowDataSchema = z.object({
  // Null means a free end, placed by its point below. The element's own box is derived from the ends.
  sourceElementId: elementIdSchema.nullable(),
  targetElementId: elementIdSchema.nullable(),
  sourceAnchor: z.enum(ARROW_ANCHORS),
  targetAnchor: z.enum(ARROW_ANCHORS),
  // Board coordinates, not relative to the element.
  sourcePoint: z.object({ x: z.number(), y: z.number() }).nullable(),
  targetPoint: z.object({ x: z.number(), y: z.number() }).nullable(),
  curvature: z.enum(['straight', 'curved', 'elbow']),
  lineStyle: z.enum(['solid', 'dashed', 'dotted']),
  arrowheadStart: z.enum(['none', 'arrow', 'circle', 'diamond']),
  arrowheadEnd: z.enum(['none', 'arrow', 'circle', 'diamond']),
  color: hexColorSchema,
  label: z.string().max(200).nullable(),
});

export const containerDataSchema = z.object({
  linkedBoardId: boardIdSchema,
  title: z.string().max(200),
  color: hexColorSchema,
  // An icon name; null, or a name the client does not know, means the default portal icon.
  icon: z.string().max(64).nullable(),
});

/** The data fields that name a stored file. A file is kept while any of them names it. */
export const ASSET_FIELDS = [
  'assetId',
  'thumbnailAssetId',
  'imageAssetId',
  'iconAssetId',
  'sourceAssetId',
] as const;

export const frameDataSchema = z.object({
  title: z.string().max(200).nullable(),
  color: hexColorSchema,
});

export const colorSwatchDataSchema = z.object({
  colors: z.array(hexColorSchema).min(1).max(12),
  // Null when the colours were picked by hand rather than taken from an image.
  sourceAssetId: assetIdSchema.nullable(),
});

export const STAMP_MARKS = [
  'yes',
  'no',
  'maybe',
  'love',
  'more',
  'less',
  'question',
  'important',
  'idea',
  'change',
  'look',
  'here',
  'top_pick',
  'one',
  'two',
  'three',
  'on_hold',
] as const;
export type StampMark = (typeof STAMP_MARKS)[number];

export const STAMP_WORD_MAX_LENGTH = 24;

export const stickerDataSchema = z.union([
  z.object({ mark: z.enum(STAMP_MARKS), color: hexColorSchema }),
  z.object({ date: z.iso.date(), color: hexColorSchema }),
  z.object({ word: z.string().min(1).max(STAMP_WORD_MAX_LENGTH), color: hexColorSchema }),
  // The app no longer offers these, and still draws them on the boards that hold one.
  z.object({ emoji: z.string().min(1).max(16) }),
]);

const elementBaseSchema = z.object({
  id: elementIdSchema,
  boardId: boardIdSchema,
  // A frame only. When set, x and y are relative to that frame.
  parentElementId: elementIdSchema.nullable(),
  x: z.number(),
  y: z.number(),
  width: z.number().nonnegative(),
  height: z.number().nonnegative(),
  rotation: z.number(),
  // Fractional index; sorting by index, then id, gives the render order.
  index: z.string().min(1),
  locked: z.boolean(),
  tags: tagsSchema,
});

export const projectedElementSchema = z.discriminatedUnion('type', [
  elementBaseSchema.extend({ type: z.literal('note'), data: noteDataSchema }),
  elementBaseSchema.extend({ type: z.literal('image'), data: imageDataSchema }),
  elementBaseSchema.extend({ type: z.literal('video'), data: videoDataSchema }),
  elementBaseSchema.extend({ type: z.literal('link'), data: linkDataSchema }),
  elementBaseSchema.extend({ type: z.literal('file'), data: fileDataSchema }),
  elementBaseSchema.extend({ type: z.literal('drawing'), data: drawingDataSchema }),
  elementBaseSchema.extend({ type: z.literal('arrow'), data: arrowDataSchema }),
  elementBaseSchema.extend({ type: z.literal('container'), data: containerDataSchema }),
  elementBaseSchema.extend({ type: z.literal('frame'), data: frameDataSchema }),
  elementBaseSchema.extend({ type: z.literal('color_swatch'), data: colorSwatchDataSchema }),
  elementBaseSchema.extend({ type: z.literal('sticker'), data: stickerDataSchema }),
]);
export type ProjectedElement = z.infer<typeof projectedElementSchema>;

export type RichTextOp = { insert: string; attributes?: Record<string, unknown> };

export type RichTextNode =
  | { element: string; attributes: Record<string, unknown>; children: RichTextNode[] }
  | { text: RichTextOp[] };

const richTextOpSchema = z.object({
  insert: z.string(),
  attributes: z.record(z.string(), z.unknown()).optional(),
});

const richTextNodeSchema: z.ZodType<RichTextNode> = z.lazy(() =>
  z.union([
    z.object({
      element: z.string().min(1).max(64),
      attributes: z.record(z.string(), z.unknown()),
      children: z.array(richTextNodeSchema),
    }),
    z.object({ text: z.array(richTextOpSchema) }),
  ]),
);

export const richTextSchema = z.array(richTextNodeSchema);

export type ElementDataFor<T extends ElementType> = Extract<ProjectedElement, { type: T }>['data'];

/** A row of board_elements, as the projector writes it. */
export const projectedElementRowSchema = z.intersection(
  projectedElementSchema,
  z.object({
    // Output only, never accepted as input.
    zIndex: z.number().int().nonnegative(),
    searchText: z.string(),
    // Null for every card but a note.
    content: richTextSchema.nullable(),
  }),
);
export type ProjectedElementRow = z.infer<typeof projectedElementRowSchema>;

/** Container is left out on purpose. */
export const PARENTING_ELEMENT_TYPES = ['frame'] as const;
export const canHaveChildren = (type: ElementType): boolean =>
  (PARENTING_ELEMENT_TYPES as readonly ElementType[]).includes(type);

/** Read only: a card changes through the board's document. */
export const boardCardSchema = z.object({
  id: elementIdSchema,
  type: elementTypeSchema,
  parentElementId: elementIdSchema.nullable(),
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
  rotation: z.number(),
  zIndex: z.number().int(),
  locked: z.boolean(),
  linkedBoardId: boardIdSchema.nullable(),
  tags: z.array(z.string()),
  data: z.record(z.string(), z.unknown()),
  // Null for every card but a note.
  content: richTextSchema.nullable(),
  text: z.string(),
  updatedAt: isoDateTimeSchema,
});
export type BoardCard = z.infer<typeof boardCardSchema>;
