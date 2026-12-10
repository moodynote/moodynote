import { newElementId, type ElementId, type ElementType } from '@moodynote/shared-types';
import * as Y from 'yjs';
import {
  ARROW_ELEMENT_ID_FIELDS,
  ARROW_POINT_FIELDS,
  asPoint,
  detach,
  isCopyable,
  numberField,
} from './carry.js';
import { asDataMap } from './document.js';
import { createElement, getElementNode, readTags } from './element.js';
import { ELEMENT_FIELD, NOTE_TEXT_FIELD } from './schema.js';
import { extractPlainText } from './text.js';

const CLIPPING_ELEMENTS = 'clipping';

const LINK_URL_FIELD = 'url';

export type ElementSnapshot = {
  id: ElementId;
  type: ElementType;
  width: number;
  height: number;
  rotation: number;
  locked: boolean;
  tags: string[];
  dx: number;
  dy: number;
  data: Y.Map<unknown>;
};

/** A Yjs clone outside any document reads empty, so the copies live in a document of their own. */
export type Clipping = {
  elements: ElementSnapshot[];
  width: number;
  height: number;
  holder: Y.Doc;
};

const asElementId = (value: unknown): ElementId | null =>
  typeof value === 'string' && value !== '' ? (value as ElementId) : null;

const areArrowEndsCopied = (node: Y.Map<unknown>, copiedIds: ReadonlySet<string>): boolean => {
  const data = asDataMap(node.get(ELEMENT_FIELD.data));
  if (data === null) return false;

  return ARROW_ELEMENT_ID_FIELDS.every((field) => {
    const held = data.get(field);
    return typeof held !== 'string' || held === '' || copiedIds.has(held);
  });
};

/** Null when nothing in the selection can be copied. */
export const snapshotElements = (doc: Y.Doc, ids: readonly ElementId[]): Clipping | null => {
  const collected: { id: ElementId; node: Y.Map<unknown>; x: number; y: number }[] = [];

  const boardCoordinate = (node: Y.Map<unknown>, field: string): number => {
    const parent = asElementId(node.get(ELEMENT_FIELD.parentId));
    const frame = parent === null ? null : getElementNode(doc, parent);
    return numberField(node, field) + (frame === null ? 0 : numberField(frame, field));
  };

  for (const id of ids) {
    const node = getElementNode(doc, id);
    if (node === null || !isCopyable(node.get(ELEMENT_FIELD.type))) continue;
    collected.push({
      id,
      node,
      x: boardCoordinate(node, ELEMENT_FIELD.x),
      y: boardCoordinate(node, ELEMENT_FIELD.y),
    });
  }

  const copiedIds = new Set(collected.map((entry) => entry.id));
  const copyable = collected.filter(
    ({ node }) => node.get(ELEMENT_FIELD.type) !== 'arrow' || areArrowEndsCopied(node, copiedIds),
  );

  if (copyable.length === 0) return null;

  const left = Math.min(...copyable.map((entry) => entry.x));
  const top = Math.min(...copyable.map((entry) => entry.y));
  let right = left;
  let bottom = top;

  const holder = new Y.Doc();
  const bags = holder.getArray<Y.Map<unknown>>(CLIPPING_ELEMENTS);

  const elements = copyable.map(({ id, node, x, y }) => {
    const width = numberField(node, ELEMENT_FIELD.width);
    const height = numberField(node, ELEMENT_FIELD.height);
    const type = node.get(ELEMENT_FIELD.type) as ElementType;
    right = Math.max(right, x + width);
    bottom = Math.max(bottom, y + height);

    // Yjs reads back values only from an integrated map, so it is pushed before it is filled.
    const bag = new Y.Map<unknown>();
    bags.push([bag]);

    const source = asDataMap(node.get(ELEMENT_FIELD.data));
    if (source !== null) {
      for (const [key, value] of source.entries()) bag.set(key, detach(value));
    }

    if (type === 'arrow') {
      for (const field of ARROW_POINT_FIELDS) {
        const point = asPoint(bag.get(field));
        if (point !== null) bag.set(field, { x: point.x - left, y: point.y - top });
      }
    }

    return {
      id,
      type,
      width,
      height,
      rotation: numberField(node, ELEMENT_FIELD.rotation),
      locked: node.get(ELEMENT_FIELD.locked) === true,
      tags: readTags(node.get(ELEMENT_FIELD.tags)),
      dx: x - left,
      dy: y - top,
      data: bag,
    };
  });

  return { elements, width: right - left, height: bottom - top, holder };
};

const textOf = (element: ElementSnapshot): string => {
  if (element.type === 'note') {
    const fragment = element.data.get(NOTE_TEXT_FIELD);
    return fragment instanceof Y.XmlFragment ? extractPlainText(fragment).trim() : '';
  }

  if (element.type === 'link') {
    const url = element.data.get(LINK_URL_FIELD);
    return typeof url === 'string' ? url : '';
  }

  return '';
};

export const clippingText = (clipping: Clipping): string =>
  clipping.elements
    .map(textOf)
    .filter((line) => line !== '')
    .join('\n\n');

export const restoreElements = (
  doc: Y.Doc,
  clipping: Clipping,
  topLeft: { x: number; y: number },
): ElementId[] => {
  const newIds = new Map<ElementId, ElementId>(
    clipping.elements.map((element) => [element.id, newElementId()]),
  );

  doc.transact(() => {
    for (const element of clipping.elements) {
      const data: Record<string, unknown> = {};
      for (const [key, value] of element.data.entries()) data[key] = detach(value);

      if (element.type === 'arrow') {
        for (const field of ARROW_ELEMENT_ID_FIELDS) {
          const held = data[field];
          data[field] = typeof held === 'string' ? (newIds.get(held as ElementId) ?? null) : null;
        }
        for (const field of ARROW_POINT_FIELDS) {
          const point = asPoint(data[field]);
          data[field] = point === null ? null : { x: topLeft.x + point.x, y: topLeft.y + point.y };
        }
      }

      createElement(doc, {
        id: newIds.get(element.id),
        type: element.type,
        x: topLeft.x + element.dx,
        y: topLeft.y + element.dy,
        width: element.width,
        height: element.height,
        rotation: element.rotation,
        locked: element.locked,
        tags: element.tags,
        data: data as never,
      });
    }
  });

  return [...newIds.values()];
};
