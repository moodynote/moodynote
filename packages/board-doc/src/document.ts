import type { BoardId } from '@moodynote/shared-types';
import * as Y from 'yjs';
import { BOARD_DOC_ELEMENTS, BOARD_DOC_META, META_FIELD } from './schema.js';

export type ElementNode = Y.Map<unknown>;
export type ElementsMap = Y.Map<ElementNode>;
export type MetaMap = Y.Map<unknown>;

export const getElements = (doc: Y.Doc): ElementsMap => doc.getMap<ElementNode>(BOARD_DOC_ELEMENTS);

/** A bare instanceof check narrows to Y.Map<any>, which would spread any through every read. */
export const asDataMap = (value: unknown): Y.Map<unknown> | null =>
  value instanceof Y.Map ? (value as Y.Map<unknown>) : null;

export const getMeta = (doc: Y.Doc): MetaMap => doc.getMap<unknown>(BOARD_DOC_META);

export const createBoardDoc = (boardId: BoardId): Y.Doc => {
  const doc = new Y.Doc();
  getMeta(doc).set(META_FIELD.boardId, boardId);
  return doc;
};

export const getBoardId = (doc: Y.Doc): BoardId | null => {
  const value = getMeta(doc).get(META_FIELD.boardId);
  return typeof value === 'string' ? (value as BoardId) : null;
};

export type BoardViewSettings = {
  showDotGrid: boolean;
  snapToGrid: boolean;
  snapToCards: boolean;
};

const DEFAULT_VIEW_SETTINGS: BoardViewSettings = {
  showDotGrid: true,
  snapToGrid: false,
  snapToCards: true,
};

export const getViewSettings = (doc: Y.Doc): BoardViewSettings => {
  const meta = getMeta(doc);
  const showDotGrid = meta.get(META_FIELD.showDotGrid);
  const snapToGrid = meta.get(META_FIELD.snapToGrid);
  const snapToCards = meta.get(META_FIELD.snapToCards);
  return {
    showDotGrid: typeof showDotGrid === 'boolean' ? showDotGrid : DEFAULT_VIEW_SETTINGS.showDotGrid,
    snapToGrid: typeof snapToGrid === 'boolean' ? snapToGrid : DEFAULT_VIEW_SETTINGS.snapToGrid,
    snapToCards: typeof snapToCards === 'boolean' ? snapToCards : DEFAULT_VIEW_SETTINGS.snapToCards,
  };
};

export const setViewSettings = (doc: Y.Doc, settings: Partial<BoardViewSettings>): void => {
  const meta = getMeta(doc);
  doc.transact(() => {
    if (settings.showDotGrid !== undefined) meta.set(META_FIELD.showDotGrid, settings.showDotGrid);
    if (settings.snapToGrid !== undefined) meta.set(META_FIELD.snapToGrid, settings.snapToGrid);
    if (settings.snapToCards !== undefined) {
      meta.set(META_FIELD.snapToCards, settings.snapToCards);
    }
  });
};

export const encodeBoardDoc = (doc: Y.Doc): Uint8Array => Y.encodeStateAsUpdate(doc);

export const decodeBoardDoc = (state: Uint8Array): Y.Doc => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, state);
  return doc;
};
