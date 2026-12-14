import {
  asDataMap,
  createElement,
  ELEMENT_FIELD,
  getElementNode,
  getElements,
  highestIndex,
  indexAfter,
  indexBefore,
  lowestIndex,
  readTags,
  updateElement,
  type ElementNode,
  type WriteOrigin,
} from '@moodynote/board-doc';
import type { AssetId, ElementId, ElementType } from '@moodynote/shared-types';
import { DEFAULT_NOTE_COLOR, paperColor } from '@moodynote/ui';
import type * as Y from 'yjs';
import type { Ends, Point, Size } from './geometry';
import { resizedInPlace } from './rotation';
import { LINK_SIZE } from './sizing';

export const NOTE_WIDTH = 220;
export const NOTE_HEIGHT = 160;

export type NoteVariant = 'flat' | 'sticky' | 'checklist';

export type CanvasElement = {
  id: ElementId;
  type: ElementType;
  x: number;
  y: number;
  width: number;
  height: number;
  /** In radians, about the middle. */
  rotation: number;
  index: string;
  locked: boolean;
  tags: readonly string[];
  // A child's stored x and y are relative to this frame, not to the board.
  parentId: ElementId | null;
  // Arrows only, set by placeArrows; null when an end holds something no longer on the board.
  ends?: Ends | null;
  node: ElementNode;
};

const asNumber = (value: unknown, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;

const asString = (value: unknown, fallback: string): string =>
  typeof value === 'string' ? value : fallback;

const asElementId = (value: unknown): ElementId | null =>
  typeof value === 'string' && value !== '' ? (value as ElementId) : null;

export const readElements = (doc: Y.Doc): CanvasElement[] => {
  const elements: CanvasElement[] = [];

  for (const [id, node] of getElements(doc).entries()) {
    const type = node.get(ELEMENT_FIELD.type);
    if (typeof type !== 'string') continue;

    elements.push({
      id: id as ElementId,
      type: type as ElementType,
      x: asNumber(node.get(ELEMENT_FIELD.x), 0),
      y: asNumber(node.get(ELEMENT_FIELD.y), 0),
      width: asNumber(node.get(ELEMENT_FIELD.width), NOTE_WIDTH),
      height: asNumber(node.get(ELEMENT_FIELD.height), NOTE_HEIGHT),
      rotation: asNumber(node.get(ELEMENT_FIELD.rotation), 0),
      index: asString(node.get(ELEMENT_FIELD.index), ''),
      locked: node.get(ELEMENT_FIELD.locked) === true,
      tags: readTags(node.get(ELEMENT_FIELD.tags)),
      parentId: asElementId(node.get(ELEMENT_FIELD.parentId)),
      node,
    });
  }

  // Render order. Y.Map iterates in insertion order, which differs between clients.
  return elements.sort((a, b) =>
    a.index === b.index ? a.id.localeCompare(b.id) : a.index < b.index ? -1 : 1,
  );
};

export const elementColor = (element: CanvasElement): string =>
  paperColor(
    asString(asDataMap(element.node.get(ELEMENT_FIELD.data))?.get('color'), DEFAULT_NOTE_COLOR),
  );

export const noteVariant = (element: CanvasElement): NoteVariant => {
  const variant = asDataMap(element.node.get(ELEMENT_FIELD.data))?.get('variant');
  return variant === 'sticky' || variant === 'checklist' ? variant : 'flat';
};

export const addNote = (doc: Y.Doc, position: { x: number; y: number }, text = ''): ElementId =>
  createElement(doc, {
    type: 'note',
    x: Math.round(position.x),
    y: Math.round(position.y),
    width: NOTE_WIDTH,
    height: NOTE_HEIGHT,
    data: { variant: 'sticky', color: DEFAULT_NOTE_COLOR },
    text,
  });

export const IMAGE_MAX_SIDE = 360;

export const imageBox = (
  width: number | null | undefined,
  height: number | null | undefined,
): { width: number; height: number } => {
  if (width == null || height == null || width <= 0 || height <= 0) {
    return { width: IMAGE_MAX_SIDE, height: IMAGE_MAX_SIDE };
  }

  const scale = Math.min(1, IMAGE_MAX_SIDE / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
};

/** A null assetId holds the image's place while the upload is in flight. */
export const addImage = (
  doc: Y.Doc,
  position: { x: number; y: number },
  assetId: AssetId | null,
  natural: { width: number; height: number } | null,
): ElementId => {
  const size = imageBox(natural?.width, natural?.height);

  return createElement(doc, {
    type: 'image',
    x: Math.round(position.x),
    y: Math.round(position.y),
    width: size.width,
    height: size.height,
    data: {
      assetId,
      naturalWidth: natural?.width ?? null,
      naturalHeight: natural?.height ?? null,
      alt: null,
    },
  });
};

export const attachImage = (
  doc: Y.Doc,
  id: ElementId,
  assetId: AssetId,
  natural: { width: number; height: number } | null,
): void => {
  const size = imageBox(natural?.width, natural?.height);

  doc.transact(() => {
    setElementData(
      doc,
      id,
      {
        assetId,
        naturalWidth: natural?.width ?? null,
        naturalHeight: natural?.height ?? null,
      },
      'upload',
    );
    updateElement(
      doc,
      id,
      resizePatch(doc, id, { width: size.width, height: size.height }),
      'upload',
    );
  }, 'upload');
};

export const elementAssetId = (element: CanvasElement): AssetId | null => {
  const value = asDataMap(element.node.get(ELEMENT_FIELD.data))?.get('assetId');
  return typeof value === 'string' ? (value as AssetId) : null;
};

export const naturalSize = (element: CanvasElement): { width: number; height: number } | null => {
  const data = asDataMap(element.node.get(ELEMENT_FIELD.data));
  const width = data?.get('naturalWidth');
  const height = data?.get('naturalHeight');

  if (typeof width !== 'number' || typeof height !== 'number') return null;
  return width > 0 && height > 0 ? { width, height } : null;
};

export const moveElement = (doc: Y.Doc, id: ElementId, x: number, y: number): void => {
  updateElement(doc, id, { x: Math.round(x), y: Math.round(y) });
};

export const rotateElement = (doc: Y.Doc, id: ElementId, rotation: number): void => {
  updateElement(doc, id, { rotation });
};

const resizePatch = (doc: Y.Doc, id: ElementId, size: Size): Size & Partial<Point> => {
  const node = getElementNode(doc, id);
  const rotation = asNumber(node?.get(ELEMENT_FIELD.rotation), 0);
  if (node === null || rotation === 0) return size;

  const box = {
    x: asNumber(node.get(ELEMENT_FIELD.x), 0),
    y: asNumber(node.get(ELEMENT_FIELD.y), 0),
    width: asNumber(node.get(ELEMENT_FIELD.width), size.width),
    height: asNumber(node.get(ELEMENT_FIELD.height), size.height),
    rotation,
  };
  return { ...size, ...resizedInPlace(box, size) };
};

export const resizeElement = (doc: Y.Doc, id: ElementId, width: number, height: number): void => {
  const size = { width: Math.round(width), height: Math.round(height) };
  updateElement(doc, id, resizePatch(doc, id, size));
};

export const fitElement = (
  doc: Y.Doc,
  id: ElementId,
  size: { width: number; height: number },
): void => {
  const { width, height } = size;
  updateElement(doc, id, resizePatch(doc, id, { width, height }), 'fit');
};

export const LINK_WIDTH = LINK_SIZE.width;
export const LINK_HEIGHT = LINK_SIZE.height;

export type LinkCard = {
  url: string;
  title: string | null;
  description: string | null;
  siteName: string | null;
  imageAssetId: AssetId | null;
  iconAssetId: AssetId | null;
  fetched: boolean;
};

export const addLink = (doc: Y.Doc, position: { x: number; y: number }, url: string): ElementId =>
  createElement(doc, {
    type: 'link',
    x: Math.round(position.x),
    y: Math.round(position.y),
    width: LINK_WIDTH,
    height: LINK_HEIGHT,
    data: {
      url,
      title: null,
      description: null,
      siteName: null,
      imageAssetId: null,
      iconAssetId: null,
      fetchedAt: null,
    },
  });

export const attachPreview = (
  doc: Y.Doc,
  id: ElementId,
  preview: Omit<LinkCard, 'fetched'> & { fetchedAt: string },
): void => {
  setElementData(
    doc,
    id,
    {
      url: preview.url,
      title: preview.title,
      description: preview.description,
      siteName: preview.siteName,
      imageAssetId: preview.imageAssetId,
      iconAssetId: preview.iconAssetId,
      fetchedAt: preview.fetchedAt,
    },
    'upload',
  );
};

export const linkCard = (element: CanvasElement): LinkCard | null => {
  const data = asDataMap(element.node.get(ELEMENT_FIELD.data));
  const url = data?.get('url');
  if (typeof url !== 'string') return null;

  return {
    url,
    title: asNullableString(data?.get('title')),
    description: asNullableString(data?.get('description')),
    siteName: asNullableString(data?.get('siteName')),
    imageAssetId: asAssetId(data?.get('imageAssetId')),
    iconAssetId: asAssetId(data?.get('iconAssetId')),
    fetched: typeof data?.get('fetchedAt') === 'string',
  };
};

const asNullableString = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value : null;

const asAssetId = (value: unknown): AssetId | null =>
  typeof value === 'string' && value !== '' ? (value as AssetId) : null;

export const raiseElement = (doc: Y.Doc, id: ElementId): void => {
  updateElement(doc, id, { index: indexAfter(highestIndex(doc)) });
};

export const lowerElement = (doc: Y.Doc, id: ElementId): void => {
  updateElement(doc, id, { index: indexBefore(lowestIndex(doc)) });
};

export const setLocked = (doc: Y.Doc, id: ElementId, locked: boolean): void => {
  updateElement(doc, id, { locked });
};

export const setElementData = (
  doc: Y.Doc,
  id: ElementId,
  patch: Record<string, unknown>,
  origin?: WriteOrigin,
): void => {
  const data = asDataMap(getElementNode(doc, id)?.get(ELEMENT_FIELD.data));
  if (data === null) return;

  doc.transact(() => {
    for (const [key, value] of Object.entries(patch)) data.set(key, value);
  }, origin);
};

export const removeElement = (doc: Y.Doc, id: ElementId, origin?: WriteOrigin): void => {
  doc.transact(() => getElements(doc).delete(id), origin);
};
