import {
  ASSET_FIELDS,
  newBoardId,
  newElementId,
  type ElementId,
  type ElementType,
  type ProjectedElement,
  type SystemTemplate,
} from '@moodynote/shared-types';
import * as Y from 'yjs';
import {
  ARROW_ELEMENT_ID_FIELDS,
  ARROW_POINT_FIELDS,
  asPoint,
  detach,
  isCopyable,
  numberField,
} from './carry.js';
import {
  asDataMap,
  getElements,
  getMeta,
  getViewSettings,
  setViewSettings,
  type ElementNode,
} from './document.js';
import { createElement, readTags } from './element.js';
import { parseElement } from './project.js';
import { ELEMENT_FIELD, META_FIELD } from './schema.js';

const VIEW_FIELDS = [META_FIELD.showDotGrid, META_FIELD.snapToGrid, META_FIELD.snapToCards];

const asElementId = (value: unknown): ElementId | null =>
  typeof value === 'string' && value !== '' ? (value as ElementId) : null;

const hasNoPendingUpload = (element: ProjectedElement): boolean => {
  switch (element.type) {
    case 'image':
    case 'file':
      return element.data.assetId !== null;
    case 'video':
      return element.data.source !== 'upload' || element.data.assetId !== null;
    default:
      return true;
  }
};

const dataOf = (node: ElementNode): Map<string, unknown> =>
  new Map(asDataMap(node.get(ELEMENT_FIELD.data))?.entries() ?? []);

const areHeldEndsIncluded = (node: ElementNode, includedIds: ReadonlySet<string>): boolean => {
  const data = dataOf(node);
  return ARROW_ELEMENT_ID_FIELDS.every((field) => {
    const held = data.get(field);
    return typeof held !== 'string' || held === '' || includedIds.has(held);
  });
};

const holdsAnyCard = (node: ElementNode): boolean => {
  const data = dataOf(node);
  return ARROW_ELEMENT_ID_FIELDS.some((field) => asElementId(data.get(field)) !== null);
};

export const templateOf = (doc: Y.Doc, frameId: ElementId | null = null): Y.Doc => {
  const placeholderBoardId = newBoardId();
  const usableNodes = new Map<ElementId, ElementNode>();
  for (const [id, node] of getElements(doc).entries()) {
    if (!isCopyable(node.get(ELEMENT_FIELD.type))) continue;
    const parsed = parseElement(placeholderBoardId, id, node);
    if (parsed.success && hasNoPendingUpload(parsed.data)) usableNodes.set(id as ElementId, node);
  }

  const frame = frameId === null ? null : (usableNodes.get(frameId) ?? null);
  if (frameId !== null && frame?.get(ELEMENT_FIELD.type) !== 'frame') return new Y.Doc();

  const parentOf = (node: ElementNode) => asElementId(node.get(ELEMENT_FIELD.parentId));
  const inScope = (id: ElementId, node: ElementNode) =>
    frameId === null || id === frameId || parentOf(node) === frameId;

  const includedIds = new Set<string>();
  for (const [id, node] of usableNodes) {
    if (node.get(ELEMENT_FIELD.type) !== 'arrow' && inScope(id, node)) includedIds.add(id);
  }
  for (const [id, node] of usableNodes) {
    if (node.get(ELEMENT_FIELD.type) !== 'arrow') continue;
    if ((inScope(id, node) || holdsAnyCard(node)) && areHeldEndsIncluded(node, includedIds))
      includedIds.add(id);
  }

  const dx = frame === null ? 0 : numberField(frame, ELEMENT_FIELD.x);
  const dy = frame === null ? 0 : numberField(frame, ELEMENT_FIELD.y);
  const template = new Y.Doc();

  template.transact(() => {
    for (const id of includedIds) {
      const node = usableNodes.get(id as ElementId);
      if (node === undefined) continue;
      const type = node.get(ELEMENT_FIELD.type) as ElementType;
      const data: Record<string, unknown> = {};
      for (const [key, value] of dataOf(node)) data[key] = detach(value);

      if (type === 'arrow') {
        for (const field of ARROW_POINT_FIELDS) {
          const point = asPoint(data[field]);
          data[field] = point === null ? null : { x: point.x - dx, y: point.y - dy };
        }
      }

      // A card's position is relative to its frame; one left without its frame adds the frame's.
      const parent = parentOf(node);
      const keepsParent = parent !== null && includedIds.has(parent);
      const holder = parent === null || keepsParent ? null : (getElements(doc).get(parent) ?? null);
      const place = (field: string, shift: number) =>
        id === frameId
          ? 0
          : numberField(node, field) +
            (keepsParent ? 0 : (holder === null ? 0 : numberField(holder, field)) - shift);
      const index = node.get(ELEMENT_FIELD.index);

      createElement(template, {
        id: id as ElementId,
        type,
        x: place(ELEMENT_FIELD.x, dx),
        y: place(ELEMENT_FIELD.y, dy),
        width: numberField(node, ELEMENT_FIELD.width),
        height: numberField(node, ELEMENT_FIELD.height),
        rotation: numberField(node, ELEMENT_FIELD.rotation),
        index: typeof index === 'string' ? index : undefined,
        parentId: keepsParent ? parent : null,
        locked: node.get(ELEMENT_FIELD.locked) === true,
        tags: readTags(node.get(ELEMENT_FIELD.tags)),
        data: data as never,
      });
    }

    if (frameId === null) {
      const settings = getViewSettings(doc);
      const meta = getMeta(doc);
      setViewSettings(
        template,
        Object.fromEntries(
          VIEW_FIELDS.filter((field) => meta.has(field)).map((field) => [field, settings[field]]),
        ),
      );
    }
  });

  return template;
};

export const fillFromTemplate = (board: Y.Doc, template: Y.Doc): void => {
  const source = getElements(template);
  // Element ids must be unique across boards, so every card gets a new one.
  const newIds = new Map<string, ElementId>([...source.keys()].map((id) => [id, newElementId()]));

  board.transact(() => {
    for (const [id, node] of source.entries()) {
      const type = node.get(ELEMENT_FIELD.type) as ElementType;
      const data: Record<string, unknown> = {};
      for (const [key, value] of dataOf(node)) data[key] = detach(value);
      if (type === 'arrow') {
        for (const field of ARROW_ELEMENT_ID_FIELDS) {
          const held = asElementId(data[field]);
          data[field] = held === null ? null : (newIds.get(held) ?? null);
        }
      }

      const parent = asElementId(node.get(ELEMENT_FIELD.parentId));
      const index = node.get(ELEMENT_FIELD.index);
      createElement(board, {
        id: newIds.get(id),
        type,
        x: numberField(node, ELEMENT_FIELD.x),
        y: numberField(node, ELEMENT_FIELD.y),
        width: numberField(node, ELEMENT_FIELD.width),
        height: numberField(node, ELEMENT_FIELD.height),
        rotation: numberField(node, ELEMENT_FIELD.rotation),
        index: typeof index === 'string' ? index : undefined,
        parentId: parent === null ? null : (newIds.get(parent) ?? null),
        locked: node.get(ELEMENT_FIELD.locked) === true,
        tags: readTags(node.get(ELEMENT_FIELD.tags)),
        data: data as never,
      });
    }

    const meta = getMeta(template);
    if (VIEW_FIELDS.some((field) => meta.has(field))) {
      setViewSettings(board, getViewSettings(template));
    }
  });
};

export const assetIdsOf = (doc: Y.Doc): string[] => {
  const assetIds = new Set<string>();
  for (const node of getElements(doc).values()) {
    const data = dataOf(node);
    for (const field of ASSET_FIELDS) {
      const value = data.get(field);
      if (typeof value === 'string' && value !== '') assetIds.add(value);
    }
  }
  return [...assetIds];
};

const NOTE_WIDTH = 220;
const NOTE_HEIGHT = 160;
const FRAME_TITLE_HEIGHT = 32;
const FRAME_PADDING = 16;
const NOTE_COLOR = '#ffffff';
const FRAME_COLOR = '#e3e3e1';
const FRAME_GAP = 32;

const PANEL_SIZE = { width: 2 * NOTE_WIDTH + 3 * FRAME_PADDING, height: 368 };
const COLUMN_SIZE = {
  width: NOTE_WIDTH + 2 * FRAME_PADDING,
  height: FRAME_TITLE_HEIGHT + 3 * NOTE_HEIGHT + 4 * FRAME_PADDING,
};

const addFrame = (
  doc: Y.Doc,
  title: string,
  at: { x: number; y: number },
  size: { width: number; height: number },
): ElementId =>
  createElement(doc, {
    type: 'frame',
    ...at,
    ...size,
    data: { title, color: FRAME_COLOR },
  });

const addNotes = (doc: Y.Doc, frame: ElementId, count: number, notesPerRow: number): void => {
  for (let note = 0; note < count; note += 1) {
    createElement(doc, {
      type: 'note',
      x: FRAME_PADDING + (note % notesPerRow) * (NOTE_WIDTH + FRAME_PADDING),
      y:
        FRAME_TITLE_HEIGHT +
        FRAME_PADDING +
        Math.floor(note / notesPerRow) * (NOTE_HEIGHT + FRAME_PADDING),
      width: NOTE_WIDTH,
      height: NOTE_HEIGHT,
      parentId: frame,
      data: { variant: 'sticky', color: NOTE_COLOR },
    });
  }
};

const addColumns = (doc: Y.Doc, frames: readonly (readonly [string, number])[]): void => {
  frames.forEach(([title, noteCount], column) => {
    const frame = addFrame(
      doc,
      title,
      { x: column * (COLUMN_SIZE.width + FRAME_GAP), y: 0 },
      COLUMN_SIZE,
    );
    addNotes(doc, frame, noteCount, 1);
  });
};

const addPanels = (doc: Y.Doc, frames: readonly (readonly [string, number])[]): void => {
  frames.forEach(([title, noteCount], place) => {
    const at = {
      x: (place % 3) * (PANEL_SIZE.width + FRAME_GAP),
      y: Math.floor(place / 3) * (PANEL_SIZE.height + FRAME_GAP),
    };
    addNotes(doc, addFrame(doc, title, at, PANEL_SIZE), noteCount, 2);
  });
};

const SYSTEM_LAYOUTS: Record<SystemTemplate, (doc: Y.Doc) => void> = {
  character: (doc) =>
    addPanels(doc, [
      ['Face', 0],
      ['Silhouette', 0],
      ['Outfit', 0],
      ['Props', 0],
      ['Colours', 0],
      ['Notes', 2],
    ]),
  level: (doc) =>
    addPanels(doc, [
      ['Goals', 2],
      ['Layout', 0],
      ['Encounters', 2],
      ['Landmarks', 0],
      ['Flow', 2],
      ['References', 0],
    ]),
  competitors: (doc) =>
    addColumns(doc, [
      ['Criteria', 3],
      ['Ours', 3],
      ['Rival A', 3],
      ['Rival B', 3],
    ]),
  kanban: (doc) =>
    addColumns(doc, [
      ['To do', 3],
      ['Doing', 0],
      ['Done', 0],
    ]),
};

export const systemTemplate = (key: SystemTemplate): Y.Doc => {
  const doc = new Y.Doc();
  doc.transact(() => SYSTEM_LAYOUTS[key](doc));
  return doc;
};
