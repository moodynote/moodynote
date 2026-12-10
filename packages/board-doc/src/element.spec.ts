import { newElementId } from '@moodynote/shared-types';
import { describe, expect, it } from 'vitest';
import { getBoardId, getViewSettings, setViewSettings } from './document.js';
import {
  bringToFront,
  deleteElement,
  elementCount,
  getElementIndex,
  getNoteText,
  hasElement,
  highestIndex,
  listChildIds,
  sendToBack,
  updateElement,
  updateElementData,
} from './element.js';
import { extractPlainText } from './text.js';
import { addFrame, addNote, makeBoardDoc, TEST_BOARD_ID } from './test-support.js';

describe('board document', () => {
  it('carries its board id, so the projector can identify it from the bytes alone', () => {
    expect(getBoardId(makeBoardDoc())).toBe(TEST_BOARD_ID);
  });

  it('defaults the dot grid on and snapping off', () => {
    expect(getViewSettings(makeBoardDoc())).toEqual({
      showDotGrid: true,
      snapToGrid: false,
      snapToCards: true,
    });
  });

  it('persists changed view settings without disturbing the others', () => {
    const doc = makeBoardDoc();
    setViewSettings(doc, { snapToGrid: true });
    expect(getViewSettings(doc)).toEqual({
      showDotGrid: true,
      snapToGrid: true,
      snapToCards: true,
    });
  });
});

describe('createElement', () => {
  it('stacks new elements above existing ones by default', () => {
    const doc = makeBoardDoc();
    const first = addNote(doc);
    const second = addNote(doc);

    expect(getElementIndex(doc, first)! < getElementIndex(doc, second)!).toBe(true);
  });

  it('accepts a caller-supplied id, which is how an offline client creates elements', () => {
    const doc = makeBoardDoc();
    const id = newElementId();
    expect(addNote(doc, { id })).toBe(id);
    expect(hasElement(doc, id)).toBe(true);
  });

  it('gives a note a live rich-text fragment rather than a plain string', () => {
    const doc = makeBoardDoc();
    const id = addNote(doc, { text: 'Character reference' });

    const fragment = getNoteText(doc, id);
    expect(fragment).not.toBeNull();
    expect(extractPlainText(fragment!)).toBe('Character reference');
  });

  it('seeds pasted prose as one paragraph per line, blank lines included', () => {
    const doc = makeBoardDoc();
    const id = addNote(doc, { text: 'First line\n\nThird line' });

    const fragment = getNoteText(doc, id);
    expect(fragment!.length).toBe(3);
    expect(extractPlainText(fragment!)).toBe('First line\n\nThird line');
  });

  it('does not give a fragment to element types that have no rich text', () => {
    const doc = makeBoardDoc();
    expect(getNoteText(doc, addFrame(doc))).toBeNull();
  });

  it('reports no index at all for an empty board', () => {
    expect(highestIndex(makeBoardDoc())).toBeNull();
  });
});

describe('updateElement', () => {
  it('patches only the fields provided', () => {
    const doc = makeBoardDoc();
    const id = addNote(doc, { x: 10, y: 20 });
    const originalIndex = getElementIndex(doc, id);

    updateElement(doc, id, { x: 99 });

    expect(getElementIndex(doc, id)).toBe(originalIndex);
  });

  it('reports failure for an element that is not on the board', () => {
    expect(updateElement(makeBoardDoc(), newElementId(), { x: 1 })).toBe(false);
  });

  it('patches type-specific data without touching geometry', () => {
    const doc = makeBoardDoc();
    const id = addNote(doc);

    expect(updateElementData(doc, id, { color: '#fef08a' })).toBe(true);
  });
});

describe('layer ordering', () => {
  it('moves an element above every other element', () => {
    const doc = makeBoardDoc();
    const bottom = addNote(doc);
    addNote(doc);
    addNote(doc);

    bringToFront(doc, bottom);

    expect(getElementIndex(doc, bottom)).toBe(highestIndex(doc));
  });

  it('moves an element below every other element', () => {
    const doc = makeBoardDoc();
    addNote(doc);
    const top = addNote(doc);

    sendToBack(doc, top);

    const otherIndex = getElementIndex(doc, addNote(doc));
    expect(getElementIndex(doc, top)! < otherIndex!).toBe(true);
  });
});

describe('deleteElement', () => {
  it('removes the element from the document rather than tombstoning it', () => {
    const doc = makeBoardDoc();
    const id = addNote(doc);

    expect(deleteElement(doc, id)).toBe(true);
    expect(hasElement(doc, id)).toBe(false);
    expect(elementCount(doc)).toBe(0);
  });

  it('reports failure when the element is already gone', () => {
    expect(deleteElement(makeBoardDoc(), newElementId())).toBe(false);
  });
});

describe('frame membership', () => {
  it('lists the elements parented to a frame', () => {
    const doc = makeBoardDoc();
    const frame = addFrame(doc);
    const child = addNote(doc);
    addNote(doc);

    updateElement(doc, child, { parentId: frame });

    expect(listChildIds(doc, frame)).toEqual([child]);
  });

  it('returns nothing for a frame with no children', () => {
    const doc = makeBoardDoc();
    expect(listChildIds(doc, addFrame(doc))).toEqual([]);
  });
});
