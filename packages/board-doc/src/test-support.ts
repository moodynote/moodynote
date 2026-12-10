import { newBoardId, type BoardId, type ElementId } from '@moodynote/shared-types';
import * as Y from 'yjs';
import { createBoardDoc } from './document.js';
import { createElement, getNoteText } from './element.js';

export const TEST_BOARD_ID: BoardId = newBoardId();

export const makeBoardDoc = (boardId: BoardId = TEST_BOARD_ID): Y.Doc => createBoardDoc(boardId);

export const addNote = (
  doc: Y.Doc,
  overrides: { id?: ElementId; x?: number; y?: number; index?: string; text?: string } = {},
): ElementId =>
  createElement(doc, {
    type: 'note',
    x: overrides.x ?? 0,
    y: overrides.y ?? 0,
    width: 240,
    height: 160,
    data: { variant: 'flat', color: '#ffffff' },
    ...overrides,
  });

export const addFrame = (doc: Y.Doc, title: string | null = 'Frame'): ElementId =>
  createElement(doc, {
    type: 'frame',
    x: 0,
    y: 0,
    width: 600,
    height: 400,
    data: { title, color: '#e5e7eb' },
  });

export const typeIntoNote = (doc: Y.Doc, id: ElementId, text: string, at = 0): void => {
  const paragraph = getNoteText(doc, id)?.get(0);
  if (!(paragraph instanceof Y.XmlElement)) {
    throw new Error(`Element ${id} has no note paragraph to type into`);
  }
  paragraph.insert(at, [new Y.XmlText(text)]);
};

export const sync = (docA: Y.Doc, docB: Y.Doc): void => {
  Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA, Y.encodeStateVector(docB)));
  Y.applyUpdate(docA, Y.encodeStateAsUpdate(docB, Y.encodeStateVector(docA)));
};

export const fork = (doc: Y.Doc): Y.Doc => {
  const replica = new Y.Doc();
  Y.applyUpdate(replica, Y.encodeStateAsUpdate(doc));
  return replica;
};
