import type { BoardId, ElementId } from '@moodynote/shared-types';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { createBoardDoc, getElements } from './document.js';
import { createElement, getNoteText, updateElement } from './element.js';
import { extractPlainText } from './text.js';
import { boardDocOf, changedElementCount, replaceElements } from './version.js';

const BOARD = '11111111-1111-4111-8111-111111111111' as BoardId;
const KEPT = '01a03f32-0000-7000-8000-0000000000e1' as ElementId;
const GONE = '01a03f32-0000-7000-8000-0000000000e2' as ElementId;
const NEW = '01a03f32-0000-7000-8000-0000000000e3' as ElementId;

const addNote = (doc: Y.Doc, id: ElementId, text: string, x = 0) =>
  createElement(doc, {
    id,
    type: 'note',
    x,
    y: 0,
    width: 220,
    height: 160,
    data: { variant: 'sticky', color: '#f6e7a1' },
    text,
  });

describe('replaceElements', () => {
  it('puts the board back as it was, under the same ids, text included', () => {
    const doc = createBoardDoc(BOARD);
    addNote(doc, KEPT, 'First words', 0);
    addNote(doc, GONE, 'Deleted later');
    const version = boardDocOf(Y.encodeStateAsUpdate(doc));

    updateElement(doc, KEPT, { x: 500 });
    getElements(doc).delete(GONE);
    addNote(doc, NEW, 'Added later');

    replaceElements(doc, version);

    expect([...getElements(doc).keys()].sort()).toEqual([KEPT, GONE].sort());
    expect(getElements(doc).get(KEPT)?.get('x')).toBe(0);
    const text = getNoteText(doc, GONE);
    expect(text === null ? null : extractPlainText(text)).toBe('Deleted later');
  });

  it('is one transaction, so it is one step back', () => {
    const doc = createBoardDoc(BOARD);
    addNote(doc, KEPT, 'Before');
    const version = boardDocOf(Y.encodeStateAsUpdate(doc));
    addNote(doc, NEW, 'After');
    const history = new Y.UndoManager(getElements(doc));
    history.stopCapturing();

    replaceElements(doc, version);
    expect([...getElements(doc).keys()]).toEqual([KEPT]);

    history.undo();
    expect([...getElements(doc).keys()].sort()).toEqual([KEPT, NEW].sort());
  });
});

describe('changedElementCount', () => {
  const copyOf = (doc: Y.Doc) => boardDocOf(Y.encodeStateAsUpdate(doc));

  it('counts every element of a board with no earlier state', () => {
    const doc = createBoardDoc(BOARD);
    addNote(doc, KEPT, 'One');
    addNote(doc, GONE, 'Two');
    expect(changedElementCount(null, doc)).toBe(2);
  });

  it('counts the elements added, moved, rewritten and removed, and not those left alone', () => {
    const before = createBoardDoc(BOARD);
    addNote(before, KEPT, 'Left alone');
    addNote(before, GONE, 'Removed');
    const moved = '01a03f32-0000-7000-8000-0000000000e4' as ElementId;
    const rewritten = '01a03f32-0000-7000-8000-0000000000e5' as ElementId;
    addNote(before, moved, 'Moved');
    addNote(before, rewritten, 'Rewritten');

    const after = copyOf(before);
    getElements(after).delete(GONE);
    addNote(after, NEW, 'Added');
    updateElement(after, moved, { x: 400 });
    const fragment = getNoteText(after, rewritten);
    const paragraph = fragment?.get(0);
    if (!(paragraph instanceof Y.XmlElement)) throw new Error('No paragraph');
    const words = paragraph.get(0);
    if (!(words instanceof Y.XmlText)) throw new Error('No text');
    words.insert(0, 'Now ');

    expect(changedElementCount(before, after)).toBe(4);
    expect(changedElementCount(before, copyOf(before))).toBe(0);
  });
});
