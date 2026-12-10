import { createBoardDoc, updateElement } from '@moodynote/board-doc';
import type { BoardId, ElementId } from '@moodynote/shared-types';
import { DEFAULT_NOTE_COLOR } from '@moodynote/ui';
import { describe, expect, it } from 'vitest';
import { DEFAULT_ARROW_STYLE, placeArrows, readArrow } from './arrows';
import {
  addImage,
  addNote,
  elementColor,
  NOTE_HEIGHT,
  NOTE_WIDTH,
  noteVariant,
  readElements,
  setElementData,
  type CanvasElement,
} from './elements';
import { addFrame, placeChildren } from './frames';
import { snappedToGrid } from './geometry';
import { createHistory } from './history';
import { LEAD_GAP, leadNote, nextSpot, SIBLING_GAP } from './quick-connect';

const BOARD = '11111111-1111-4111-8111-111111111111' as BoardId;

const readBoard = (doc: ReturnType<typeof createBoardDoc>): CanvasElement[] =>
  placeArrows(placeChildren(readElements(doc)));

const find = (elements: readonly CanvasElement[], id: ElementId): CanvasElement => {
  const element = elements.find((entry) => entry.id === id);
  if (element === undefined) throw new Error('that element is not on the board');
  return element;
};

const SOURCE = { x: 100, y: 100, width: 200, height: 100 };
const SIZE = { width: 200, height: 100 };

describe('where the next note goes', () => {
  it('stands a gap away on the side asked for, centred on the card', () => {
    expect(nextSpot([], SOURCE, SIZE, 'right')).toEqual({ x: 300 + LEAD_GAP, y: 100 });
    expect(nextSpot([], SOURCE, SIZE, 'left')).toEqual({ x: 100 - LEAD_GAP - 200, y: 100 });
    expect(nextSpot([], SOURCE, SIZE, 'down')).toEqual({ x: 100, y: 200 + LEAD_GAP });
    expect(nextSpot([], SOURCE, SIZE, 'up')).toEqual({ x: 100, y: 100 - LEAD_GAP - 100 });
    expect(nextSpot([], SOURCE, { width: 100, height: 60 }, 'right')).toEqual({
      x: 300 + LEAD_GAP,
      y: 120,
    });
  });

  it('slides along the side past what already stands there', () => {
    const doc = createBoardDoc(BOARD);
    addNote(doc, { x: 300 + LEAD_GAP, y: 100 });
    addNote(doc, { x: 100, y: 200 + LEAD_GAP });
    const elements = readBoard(doc);

    const right = nextSpot(elements, SOURCE, SIZE, 'right');
    expect(right.x).toBe(300 + LEAD_GAP);
    expect(right.y).toBeGreaterThanOrEqual(100 + NOTE_HEIGHT + SIBLING_GAP / 2);
    const down = nextSpot(elements, SOURCE, SIZE, 'down');
    expect(down.y).toBe(200 + LEAD_GAP);
    expect(down.x).toBeGreaterThanOrEqual(100 + NOTE_WIDTH + SIBLING_GAP / 2);
  });

  it('is not pushed away by connectors or by the frame around it', () => {
    const doc = createBoardDoc(BOARD);
    addFrame(doc, { x: 0, y: 0 });
    const first = addNote(doc, { x: 100, y: 100 });
    const second = addNote(doc, { x: 100, y: 600 });
    leadNote(doc, readBoard(doc), find(readBoard(doc), first), 'down', DEFAULT_ARROW_STYLE);
    const elements = readBoard(doc).filter((element) => element.id !== second);

    expect(nextSpot(elements, SOURCE, SIZE, 'left')).toEqual({ x: 100 - LEAD_GAP - 200, y: 100 });
  });

  it('lands on the grid when the board snaps', () => {
    const snap = (point: { x: number; y: number }) => ({
      x: snappedToGrid(point.x),
      y: snappedToGrid(point.y),
    });
    const spot = nextSpot([], { x: 7, y: 13, width: 200, height: 100 }, SIZE, 'right', snap);

    expect(spot).toEqual({ x: snappedToGrid(207 + LEAD_GAP), y: snappedToGrid(13) });
  });
});

describe('leading a note from a card', () => {
  it('makes the note again, empty, held by a connector from the card', () => {
    const doc = createBoardDoc(BOARD);
    const source = addNote(doc, { x: 100, y: 100 }, 'Idea');
    updateElement(doc, source, { width: 300, height: 180 });
    setElementData(doc, source, { variant: 'flat', color: '#b8e0c4' });

    const { id, box } = leadNote(doc, readBoard(doc), find(readBoard(doc), source), 'right', {
      ...DEFAULT_ARROW_STYLE,
      color: '#c8402f',
    });

    const elements = readBoard(doc);
    const note = find(elements, id);
    expect(note.type).toBe('note');
    expect({ x: note.x, y: note.y, width: note.width, height: note.height }).toEqual(box);
    expect(box).toEqual({ x: 400 + LEAD_GAP, y: 100, width: 300, height: 180 });
    expect(noteVariant(note)).toBe('flat');
    expect(elementColor(note)).toBe('#b8e0c4');

    const arrows = elements.filter((element) => element.type === 'arrow');
    expect(arrows).toHaveLength(1);
    const arrow = arrows[0] === undefined ? null : readArrow(arrows[0]);
    expect(arrow).toMatchObject({
      source: { elementId: source, anchor: 'auto', point: null },
      target: { elementId: id, anchor: 'auto', point: null },
      color: '#c8402f',
    });
  });

  it('from any other card, makes a sticky note of the usual size', () => {
    const doc = createBoardDoc(BOARD);
    const image = addImage(doc, { x: 0, y: 0 }, null, { width: 400, height: 300 });

    const { id } = leadNote(
      doc,
      readBoard(doc),
      find(readBoard(doc), image),
      'down',
      DEFAULT_ARROW_STYLE,
    );

    const note = find(readBoard(doc), id);
    expect({ width: note.width, height: note.height }).toEqual({
      width: NOTE_WIDTH,
      height: NOTE_HEIGHT,
    });
    expect(noteVariant(note)).toBe('sticky');
    expect(elementColor(note)).toBe(DEFAULT_NOTE_COLOR);
  });

  it('goes in the frame its card is in, which grows to hold it', () => {
    const doc = createBoardDoc(BOARD);
    const frame = addFrame(doc, { x: 100, y: 100 });
    const source = addNote(doc, { x: 0, y: 0 });
    updateElement(doc, source, { parentId: frame, x: 300, y: 60 });
    const before = find(readBoard(doc), frame);

    const { id, box } = leadNote(
      doc,
      readBoard(doc),
      find(readBoard(doc), source),
      'right',
      DEFAULT_ARROW_STYLE,
    );

    const elements = readBoard(doc);
    const note = find(elements, id);
    const grown = find(elements, frame);
    expect(note.parentId).toBe(frame);
    expect({ x: note.x, y: note.y }).toEqual({ x: box.x, y: box.y });
    expect(grown.x).toBe(before.x);
    expect(grown.width).toBeGreaterThan(before.width);
    expect(grown.x + grown.width).toBeGreaterThanOrEqual(box.x + box.width);
  });

  it('comes back, note and connector, on one undo', () => {
    const doc = createBoardDoc(BOARD);
    const source = addNote(doc, { x: 100, y: 100 });
    const history = createHistory(doc);
    history.stopCapturing();

    leadNote(doc, readBoard(doc), find(readBoard(doc), source), 'right', DEFAULT_ARROW_STYLE);
    expect(readBoard(doc)).toHaveLength(3);

    history.undo();
    expect(readBoard(doc).map((element) => element.id)).toEqual([source]);
  });
});
