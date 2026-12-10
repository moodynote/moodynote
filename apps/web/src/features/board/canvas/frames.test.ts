import { createBoardDoc, ELEMENT_FIELD, updateElement } from '@moodynote/board-doc';
import type { BoardId, ElementId } from '@moodynote/shared-types';
import { describe, expect, it } from 'vitest';
import { addNote, readElements, setElementData, type CanvasElement } from './elements';
import {
  DEFAULT_FRAME_COLOR,
  FRAME_HEIGHT,
  FRAME_PADDING,
  FRAME_WIDTH,
  addFrame,
  minFrameSize,
  frameFor,
  frameOf,
  framedBy,
  moveFramed,
  movesWithFrame,
  placeChildren,
  placeFramed,
  readFrame,
  setFrameTitle,
  settleDrop,
} from './frames';

const BOARD = '11111111-1111-4111-8111-111111111111' as BoardId;

const readBoard = (doc: ReturnType<typeof createBoardDoc>): CanvasElement[] =>
  placeChildren(readElements(doc));

const find = (elements: readonly CanvasElement[], id: ElementId): CanvasElement => {
  const element = elements.find((entry) => entry.id === id);
  if (element === undefined) throw new Error('that element is not on the board');
  return element;
};

const createFramedNote = () => {
  const doc = createBoardDoc(BOARD);
  const frame = addFrame(doc, { x: 100, y: 100 });
  const note = addNote(doc, { x: 140, y: 160 });
  updateElement(doc, note, { parentId: frame, x: 40, y: 60 });
  return { doc, frame, note };
};

describe('a frame', () => {
  it('is placed where it was dropped, with no title and a colour of its own', () => {
    const doc = createBoardDoc(BOARD);
    const id = addFrame(doc, { x: 40, y: 80 });
    const frame = find(readBoard(doc), id);

    expect(frame).toMatchObject({ x: 40, y: 80, width: FRAME_WIDTH, height: FRAME_HEIGHT });
    expect(readFrame(frame)?.title).toBeNull();
    expect(readFrame(frame)?.color).not.toBe('');
  });

  it('painted grey before the eight were retuned is today grey', () => {
    const doc = createBoardDoc(BOARD);
    const id = addFrame(doc, { x: 0, y: 0 });
    setElementData(doc, id, { color: '#e5e3dd' });

    expect(readFrame(find(readBoard(doc), id))?.color).toBe(DEFAULT_FRAME_COLOR);
  });

  it('keeps a title, and treats an empty one as none at all', () => {
    const doc = createBoardDoc(BOARD);
    const id = addFrame(doc, { x: 0, y: 0 });

    setFrameTitle(doc, id, '  Mood  ');
    expect(readFrame(find(readBoard(doc), id))?.title).toBe('Mood');

    setFrameTitle(doc, id, '   ');
    expect(readFrame(find(readBoard(doc), id))?.title).toBeNull();
  });
});

describe('where a framed element is', () => {
  it('is its own position added to its frame, and the document holds the relative one', () => {
    const { doc, note } = createFramedNote();
    const child = find(readBoard(doc), note);

    expect(child).toMatchObject({ x: 140, y: 160 });
    expect(child.node.get(ELEMENT_FIELD.x)).toBe(40);
  });

  it('follows its frame with nothing written to it at all', () => {
    const { doc, frame, note } = createFramedNote();
    const before = find(readBoard(doc), note).node.get(ELEMENT_FIELD.x);

    updateElement(doc, frame, { x: 500 });

    expect(find(readBoard(doc), note).x).toBe(540);
    expect(find(readBoard(doc), note).node.get(ELEMENT_FIELD.x)).toBe(before);
  });

  it('is drawn straight after the frame holding it, whatever the order of the board', () => {
    const { doc, frame, note } = createFramedNote();
    const other = addNote(doc, { x: 900, y: 900 });

    expect(readBoard(doc).map((element) => element.id)).toEqual([frame, note, other]);
  });

  it('is left alone when the frame it names is not there', () => {
    const doc = createBoardDoc(BOARD);
    const note = addNote(doc, { x: 10, y: 20 });
    updateElement(doc, note, { parentId: 'a-frame-that-went' as ElementId });

    expect(find(readBoard(doc), note)).toMatchObject({ x: 10, y: 20 });
  });
});

describe('what a drop lands in', () => {
  it('is the frame the middle of the element is inside', () => {
    const doc = createBoardDoc(BOARD);
    const frame = addFrame(doc, { x: 0, y: 0 });
    const elements = readBoard(doc);

    const inside = { x: 200, y: 200, width: 220, height: 160 };
    const halfWayOut = { x: FRAME_WIDTH - 100, y: 100, width: 220, height: 160 };

    expect(frameFor(elements, inside, 'other' as ElementId)?.id).toBe(frame);
    expect(frameFor(elements, halfWayOut, 'other' as ElementId)).toBeNull();
  });

  it('is never the frame being dropped itself', () => {
    const doc = createBoardDoc(BOARD);
    const frame = addFrame(doc, { x: 0, y: 0 });
    const elements = readBoard(doc);

    expect(frameFor(elements, find(elements, frame), frame)).toBeNull();
  });

  it('is nothing at all for another frame, however far inside it lands', () => {
    const doc = createBoardDoc(BOARD);
    addFrame(doc, { x: 0, y: 0 });
    const inner = addFrame(doc, { x: 40, y: 40 });
    const elements = readBoard(doc);

    expect(frameFor(elements, { x: 60, y: 60, width: 40, height: 40 }, inner)).toBeNull();
  });
});

describe('moving and deleting', () => {
  it('moves a child by a distance on the board, not by its frame as well', () => {
    const { doc, note } = createFramedNote();

    moveFramed(doc, readBoard(doc), find(readBoard(doc), note), 10, 20);

    expect(find(readBoard(doc), note).x).toBe(150);
    expect(find(readBoard(doc), note).node.get(ELEMENT_FIELD.x)).toBe(50);
  });

  it('puts a child where the board says, and stores it measured from its frame', () => {
    const { doc, note } = createFramedNote();

    placeFramed(doc, readBoard(doc), find(readBoard(doc), note), 300, 400);

    expect(find(readBoard(doc), note)).toMatchObject({ x: 300, y: 400 });
    expect(find(readBoard(doc), note).node.get(ELEMENT_FIELD.x)).toBe(200);
  });

  it('leaves a child alone while its own frame is being moved', () => {
    const { frame, note, doc } = createFramedNote();
    const child = find(readBoard(doc), note);

    expect(movesWithFrame(child, [frame])).toBe(true);
    expect(movesWithFrame(child, [note])).toBe(false);
  });

  it('stops a resize at the far corner of what it holds', () => {
    const { doc, frame, note } = createFramedNote();
    const elements = readBoard(doc);
    const child = find(elements, note);

    expect(minFrameSize(elements, find(elements, frame))).toEqual({
      width: 40 + child.width + FRAME_PADDING,
      height: 60 + child.height + FRAME_PADDING,
    });
  });

  it('leaves an empty frame free to be made as small as any element', () => {
    const doc = createBoardDoc(BOARD);
    const id = addFrame(doc, { x: 0, y: 0 });

    expect(minFrameSize(readBoard(doc), find(readBoard(doc), id))).toEqual({ width: 0, height: 0 });
  });

  it('answers wider than the frame when a card hangs out of it', () => {
    const { doc, frame, note } = createFramedNote();
    updateElement(doc, note, { x: FRAME_WIDTH - 40 });
    const elements = readBoard(doc);

    expect(minFrameSize(elements, find(elements, frame)).width).toBeGreaterThan(FRAME_WIDTH);
  });

  it('grows the frame over a card dropped across its edge', () => {
    const { doc, frame, note } = createFramedNote();
    updateElement(doc, note, { x: FRAME_WIDTH - 160 });
    const before = find(readBoard(doc), note);

    settleDrop(doc, readBoard(doc), [before]);
    const grown = find(readBoard(doc), frame);

    expect(grown.width).toBe(before.x + before.width + FRAME_PADDING - grown.x);
    expect(find(readBoard(doc), note).x).toBe(before.x);
  });

  it('leaves the rest of the contents where they are when the corner moves', () => {
    const { doc, frame, note } = createFramedNote();
    const other = addNote(doc, { x: 300, y: 300 });
    updateElement(doc, other, { parentId: frame, x: 200, y: 200 });
    updateElement(doc, note, { y: -40 });

    const dropped = find(readBoard(doc), note);
    const stayed = find(readBoard(doc), other);
    settleDrop(doc, readBoard(doc), [dropped]);

    expect(find(readBoard(doc), frame).y).toBe(dropped.y - FRAME_PADDING);
    expect(find(readBoard(doc), other)).toMatchObject({ x: stayed.x, y: stayed.y });
    expect(find(readBoard(doc), note)).toMatchObject({ x: dropped.x, y: dropped.y });
  });

  it('leaves a frame alone when what was dropped is well inside it', () => {
    const { doc, frame, note } = createFramedNote();
    const before = find(readBoard(doc), frame);

    settleDrop(doc, readBoard(doc), [find(readBoard(doc), note)]);

    expect(find(readBoard(doc), frame)).toMatchObject({
      x: before.x,
      y: before.y,
      width: before.width,
      height: before.height,
    });
  });

  it('takes what a frame holds when the frame goes', () => {
    const { doc, frame, note } = createFramedNote();
    const other = addNote(doc, { x: 900, y: 900 });

    expect(framedBy(readBoard(doc), [frame])).toEqual([note]);
    expect(framedBy(readBoard(doc), [other])).toEqual([]);
  });

  it('names the frame an element belongs to, and nothing for a free one', () => {
    const { doc, frame, note } = createFramedNote();
    const elements = readBoard(doc);

    expect(frameOf(elements, find(elements, note))?.id).toBe(frame);
    expect(frameOf(elements, find(elements, frame))).toBeNull();
  });
});
