import { createBoardDoc } from '@moodynote/board-doc';
import type { BoardId } from '@moodynote/shared-types';
import { DEFAULT_NOTE_COLOR, NOTE_PALETTE } from '@moodynote/ui';
import { describe, expect, it } from 'vitest';
import {
  addNote,
  elementColor,
  readElements,
  resizeElement,
  rotateElement,
  setElementData,
} from './elements';
import { centreOf, rotated } from './rotation';

const BOARD_ID = '11111111-1111-4111-8111-111111111111' as BoardId;

const colorOf = (doc: ReturnType<typeof createBoardDoc>): string => {
  const [note] = readElements(doc);
  if (note === undefined) throw new Error('the note is not on the board');
  return elementColor(note);
};

describe('the colour of a note', () => {
  it('is white when it arrives', () => {
    const doc = createBoardDoc(BOARD_ID);
    addNote(doc, { x: 0, y: 0 });

    expect(colorOf(doc)).toBe(DEFAULT_NOTE_COLOR);
  });

  it('painted yellow before the eight were retuned, is today yellow', () => {
    const doc = createBoardDoc(BOARD_ID);
    const id = addNote(doc, { x: 0, y: 0 });
    setElementData(doc, id, { color: '#f8e186' });

    expect(colorOf(doc)).toBe(NOTE_PALETTE[1].hex);
  });

  it('picked by hand stays what was picked', () => {
    const doc = createBoardDoc(BOARD_ID);
    const id = addNote(doc, { x: 0, y: 0 });
    setElementData(doc, id, { color: '#3366ff' });

    expect(colorOf(doc)).toBe('#3366ff');
  });
});

describe('resizeElement', () => {
  it('keeps the size it is given, below the floor of a note too', () => {
    const doc = createBoardDoc(BOARD_ID);
    const id = addNote(doc, { x: 0, y: 0 });
    resizeElement(doc, id, 64.4, 31.6);

    expect(readElements(doc)[0]).toMatchObject({ width: 64, height: 32 });
  });

  it('keeps the top left corner of a rotated card where it is drawn', () => {
    const doc = createBoardDoc(BOARD_ID);
    const id = addNote(doc, { x: 100, y: 100 });
    rotateElement(doc, id, Math.PI / 3);
    const drawnCorner = () => {
      const [note] = readElements(doc);
      return rotated(note!, centreOf(note!), note!.rotation);
    };

    const before = drawnCorner();
    resizeElement(doc, id, 400, 90);

    expect(readElements(doc)[0]).toMatchObject({ width: 400, height: 90 });
    expect(drawnCorner().x).toBeCloseTo(before.x, 6);
    expect(drawnCorner().y).toBeCloseTo(before.y, 6);
  });
});
