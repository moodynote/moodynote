import {
  projectedElementSchema,
  type BoardId,
  type ElementId,
  type ProjectedElement,
  type ProjectedElementRow,
  type RichTextNode,
} from '@moodynote/shared-types';
import * as Y from 'yjs';
import { asDataMap, getBoardId, getElements, type ElementNode } from './document.js';
import { readTags } from './element.js';
import { sortByOrder } from './ordering.js';
import { ELEMENT_FIELD, NOTE_TEXT_FIELD } from './schema.js';
import { richTextOf } from './rich-text.js';
import { extractPlainText } from './text.js';

export type ProjectionRejection = {
  id: string;
  issues: string[];
};

export type ProjectedBoard = {
  boardId: BoardId;
  elements: ProjectedElementRow[];
  rejected: ProjectionRejection[];
};

const readData = (node: ElementNode): Record<string, unknown> => {
  const data = asDataMap(node.get(ELEMENT_FIELD.data));
  if (data === null) return {};

  const result: Record<string, unknown> = {};
  for (const [key, value] of data.entries()) {
    // Nested Yjs types, such as rich text, are left out of the projection on purpose.
    if (value instanceof Y.AbstractType) continue;
    result[key] = value;
  }
  return result;
};

const stickerText = (
  sticker: Extract<ProjectedElement, { type: 'sticker' }>['data'],
): string | null => {
  if ('word' in sticker) return sticker.word;
  if ('date' in sticker) return sticker.date;
  return 'emoji' in sticker ? sticker.emoji : null;
};

const readSearchText = (node: ElementNode, element: ProjectedElement): string => {
  if (element.type === 'note') {
    const fragment = asDataMap(node.get(ELEMENT_FIELD.data))?.get(NOTE_TEXT_FIELD);
    return fragment instanceof Y.XmlFragment ? extractPlainText(fragment).trim() : '';
  }

  const parts: (string | null)[] = (() => {
    switch (element.type) {
      case 'link':
        return [element.data.title, element.data.description, element.data.siteName];
      case 'file':
        return [element.data.filename];
      case 'container':
        return [element.data.title];
      case 'frame':
        return [element.data.title];
      case 'arrow':
        return [element.data.label];
      case 'image':
        return [element.data.alt];
      case 'sticker':
        return [stickerText(element.data)];
      case 'video':
        return [element.data.title];
      case 'drawing':
      case 'color_swatch':
        return [];
    }
  })();

  return parts.filter((part): part is string => part !== null && part.length > 0).join(' ');
};

const readContent = (node: ElementNode, element: ProjectedElement): RichTextNode[] | null => {
  if (element.type !== 'note') return null;
  const fragment = asDataMap(node.get(ELEMENT_FIELD.data))?.get(NOTE_TEXT_FIELD);
  return fragment instanceof Y.XmlFragment ? richTextOf(fragment) : null;
};

const readNumber = (node: ElementNode, key: string): unknown => node.get(key);

export const parseElement = (boardId: BoardId, id: string, node: ElementNode) =>
  projectedElementSchema.safeParse({
    id,
    boardId,
    parentElementId: node.get(ELEMENT_FIELD.parentId) ?? null,
    type: node.get(ELEMENT_FIELD.type),
    x: readNumber(node, ELEMENT_FIELD.x),
    y: readNumber(node, ELEMENT_FIELD.y),
    width: readNumber(node, ELEMENT_FIELD.width),
    height: readNumber(node, ELEMENT_FIELD.height),
    rotation: readNumber(node, ELEMENT_FIELD.rotation),
    index: node.get(ELEMENT_FIELD.index),
    locked: node.get(ELEMENT_FIELD.locked) ?? false,
    tags: readTags(node.get(ELEMENT_FIELD.tags)),
    data: readData(node),
  });

export const project = (doc: Y.Doc): ProjectedBoard => {
  const boardId = getBoardId(doc);
  if (boardId === null) {
    throw new Error('Board document has no boardId in its meta map; it was not created correctly.');
  }

  const candidates: {
    element: ProjectedElement;
    searchText: string;
    content: RichTextNode[] | null;
  }[] = [];
  const rejected: ProjectionRejection[] = [];

  for (const [id, node] of getElements(doc).entries()) {
    const parsed = parseElement(boardId, id, node);

    if (!parsed.success) {
      rejected.push({ id, issues: parsed.error.issues.map((issue) => issue.message) });
      continue;
    }

    candidates.push({
      element: parsed.data,
      searchText: readSearchText(node, parsed.data),
      content: readContent(node, parsed.data),
    });
  }

  const elements = sortByOrder(
    candidates.map((c) => ({ ...c, id: c.element.id, index: c.element.index })),
  ).map(({ element, searchText, content }, zIndex): ProjectedElementRow => ({
    ...element,
    zIndex,
    searchText,
    content,
  }));

  return { boardId, elements, rejected };
};

export const projectedElementIds = (board: ProjectedBoard): ElementId[] =>
  board.elements.map((element) => element.id);
