import {
  newElementId,
  normalizeTags,
  type ElementDataFor,
  type ElementId,
  type ElementType,
} from '@moodynote/shared-types';
import * as Y from 'yjs';
import { asDataMap, getElements, type ElementNode } from './document.js';
import { indexAfter, indexBefore } from './ordering.js';
import { ELEMENT_FIELD, NOTE_TEXT_FIELD } from './schema.js';
import { seedParagraphs } from './text.js';

export type ElementInit<T extends ElementType> = {
  id?: ElementId;
  type: T;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number;
  index?: string;
  parentId?: ElementId | null;
  locked?: boolean;
  tags?: readonly string[];
  data: ElementDataFor<T>;
  text?: string;
};

export type ElementPatch = Partial<{
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  index: string;
  parentId: ElementId | null;
  locked: boolean;
  tags: readonly string[];
}>;

const PATCH_FIELD_KEYS = {
  x: ELEMENT_FIELD.x,
  y: ELEMENT_FIELD.y,
  width: ELEMENT_FIELD.width,
  height: ELEMENT_FIELD.height,
  rotation: ELEMENT_FIELD.rotation,
  index: ELEMENT_FIELD.index,
  parentId: ELEMENT_FIELD.parentId,
  locked: ELEMENT_FIELD.locked,
  tags: ELEMENT_FIELD.tags,
} as const satisfies Record<keyof ElementPatch, string>;

export const readTags = (value: unknown): string[] =>
  Array.isArray(value)
    ? normalizeTags(value.filter((tag): tag is string => typeof tag === 'string'))
    : [];

export const getElementNode = (doc: Y.Doc, id: ElementId): ElementNode | null =>
  getElements(doc).get(id) ?? null;

export const hasElement = (doc: Y.Doc, id: ElementId): boolean => getElements(doc).has(id);

export const elementCount = (doc: Y.Doc): number => getElements(doc).size;

export const listElementIds = (doc: Y.Doc): ElementId[] =>
  [...getElements(doc).keys()] as ElementId[];

export const getElementIndex = (doc: Y.Doc, id: ElementId): string | null => {
  const value = getElementNode(doc, id)?.get(ELEMENT_FIELD.index);
  return typeof value === 'string' ? value : null;
};

const boundaryIndex = (doc: Y.Doc, edge: 'highest' | 'lowest'): string | null => {
  let result: string | null = null;
  for (const node of getElements(doc).values()) {
    const index = node.get(ELEMENT_FIELD.index);
    if (typeof index !== 'string') continue;
    if (result === null) {
      result = index;
    } else if (edge === 'highest' ? index > result : index < result) {
      result = index;
    }
  }
  return result;
};

export const highestIndex = (doc: Y.Doc): string | null => boundaryIndex(doc, 'highest');
export const lowestIndex = (doc: Y.Doc): string | null => boundaryIndex(doc, 'lowest');

export const createElement = <T extends ElementType>(
  doc: Y.Doc,
  init: ElementInit<T>,
): ElementId => {
  const id = init.id ?? newElementId();
  const elements = getElements(doc);

  doc.transact(() => {
    const node: ElementNode = new Y.Map<unknown>();
    // Integrated before it is populated, so Yjs attaches its nested types to the document.
    elements.set(id, node);

    node.set(ELEMENT_FIELD.type, init.type);
    node.set(ELEMENT_FIELD.x, init.x);
    node.set(ELEMENT_FIELD.y, init.y);
    node.set(ELEMENT_FIELD.width, init.width);
    node.set(ELEMENT_FIELD.height, init.height);
    node.set(ELEMENT_FIELD.rotation, init.rotation ?? 0);
    node.set(ELEMENT_FIELD.index, init.index ?? indexAfter(highestIndex(doc)));
    node.set(ELEMENT_FIELD.parentId, init.parentId ?? null);
    node.set(ELEMENT_FIELD.locked, init.locked ?? false);
    if (init.tags !== undefined && init.tags.length > 0)
      node.set(ELEMENT_FIELD.tags, [...init.tags]);

    const data = new Y.Map<unknown>();
    node.set(ELEMENT_FIELD.data, data);
    for (const [key, value] of Object.entries(init.data as Record<string, unknown>)) {
      data.set(key, value);
    }

    if (init.type === 'note' && !(data.get(NOTE_TEXT_FIELD) instanceof Y.XmlFragment)) {
      const fragment = new Y.XmlFragment();
      data.set(NOTE_TEXT_FIELD, fragment);
      seedParagraphs(fragment, init.text ?? '');
    }
  });

  return id;
};

/** Y.UndoManager tracks only null-origin transactions, so a named origin skips undo. */
export type WriteOrigin = 'server' | 'fit' | 'upload' | 'cascade';

export const updateElement = (
  doc: Y.Doc,
  id: ElementId,
  patch: ElementPatch,
  origin?: WriteOrigin,
): boolean => {
  const node = getElementNode(doc, id);
  if (node === null) return false;

  doc.transact(() => {
    for (const [field, key] of Object.entries(PATCH_FIELD_KEYS)) {
      const value = patch[field as keyof ElementPatch];
      if (value !== undefined) node.set(key, value);
    }
  }, origin);
  return true;
};

export const updateElementData = <T extends ElementType>(
  doc: Y.Doc,
  id: ElementId,
  patch: Partial<ElementDataFor<T>>,
  origin?: WriteOrigin,
): boolean => {
  const data = asDataMap(getElementNode(doc, id)?.get(ELEMENT_FIELD.data));
  if (data === null) return false;

  doc.transact(() => {
    for (const [key, value] of Object.entries(patch as Record<string, unknown>)) {
      if (value !== undefined) data.set(key, value);
    }
  }, origin);
  return true;
};

export const deleteElement = (doc: Y.Doc, id: ElementId): boolean => {
  const elements = getElements(doc);
  if (!elements.has(id)) return false;
  elements.delete(id);
  return true;
};

export const bringToFront = (doc: Y.Doc, id: ElementId): boolean =>
  updateElement(doc, id, { index: indexAfter(highestIndex(doc)) });

export const sendToBack = (doc: Y.Doc, id: ElementId): boolean =>
  updateElement(doc, id, { index: indexBefore(lowestIndex(doc)) });

export const getNoteText = (doc: Y.Doc, id: ElementId): Y.XmlFragment | null => {
  const data = asDataMap(getElementNode(doc, id)?.get(ELEMENT_FIELD.data));
  const fragment = data?.get(NOTE_TEXT_FIELD);
  return fragment instanceof Y.XmlFragment ? fragment : null;
};

export const listChildIds = (doc: Y.Doc, parentId: ElementId): ElementId[] => {
  const children: ElementId[] = [];
  for (const [id, node] of getElements(doc).entries()) {
    if (node.get(ELEMENT_FIELD.parentId) === parentId) children.push(id as ElementId);
  }
  return children;
};
