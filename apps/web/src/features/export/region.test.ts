import { createBoardDoc, updateElement } from '@moodynote/board-doc';
import type { BoardId } from '@moodynote/shared-types';
import { describe, expect, it } from 'vitest';
import { addArrow, DEFAULT_ARROW_STYLE, placeArrows } from '../board/canvas/arrows';
import { addNote, NOTE_HEIGHT, NOTE_WIDTH, readElements } from '../board/canvas/elements';
import { addFrame, FRAME_HEIGHT, FRAME_WIDTH, placeChildren } from '../board/canvas/frames';
import { exportRegion, frameContents, pixelRatio } from './region';

const BOARD = '11111111-1111-4111-8111-111111111111' as BoardId;

const placed = (doc: ReturnType<typeof createBoardDoc>) =>
  placeArrows(placeChildren(readElements(doc)));

describe('exportRegion', () => {
  it('holds every card with room around it, and the tags under the lowest', () => {
    const doc = createBoardDoc(BOARD);
    addNote(doc, { x: 100, y: 50 });
    const low = addNote(doc, { x: 400, y: 300 });
    updateElement(doc, low, { tags: ['forest'] });

    expect(exportRegion(placed(doc))).toEqual({
      x: 100 - 48,
      y: 50 - 48,
      width: 400 + NOTE_WIDTH - 100 + 96,
      height: 300 + NOTE_HEIGHT + 26 - 50 + 96,
    });
  });

  it('holds a rotated card as it is drawn', () => {
    const doc = createBoardDoc(BOARD);
    const note = addNote(doc, { x: 0, y: 0 });
    updateElement(doc, note, { width: 400, height: 100, rotation: Math.PI / 2 });

    const region = exportRegion(placed(doc));
    expect(region.x).toBeCloseTo(150 - 48, 6);
    expect(region.y).toBeCloseTo(-150 - 48, 6);
    expect(region.width).toBeCloseTo(100 + 96, -1);
    expect(region.height).toBeCloseTo(400 + 96, -1);
  });

  it('gives a board with nothing on it a page of its own', () => {
    expect(exportRegion([])).toEqual({ x: 0, y: 0, width: 640, height: 400 });
  });
});

describe('frameContents', () => {
  it('is the frame, its cards and the connectors held at both ends by them', () => {
    const doc = createBoardDoc(BOARD);
    const frame = addFrame(doc, { x: 0, y: 0 });
    const first = addNote(doc, { x: 40, y: 80 });
    updateElement(doc, first, { parentId: frame, x: 40, y: 80 });
    const second = addNote(doc, { x: 300, y: 80 });
    updateElement(doc, second, { parentId: frame, x: 300, y: 80 });
    const outside = addNote(doc, { x: 2000, y: 0 });

    const end = (elementId: typeof first) => ({ elementId, anchor: 'right' as const, point: null });
    const inside = addArrow(doc, placed(doc), {
      ...DEFAULT_ARROW_STYLE,
      source: end(first),
      target: end(second),
    });
    const across = addArrow(doc, placed(doc), {
      ...DEFAULT_ARROW_STYLE,
      source: end(first),
      target: end(outside),
    });
    expect(inside).not.toBeNull();
    expect(across).not.toBeNull();

    const keep = frameContents(placed(doc), frame);
    expect([...keep].sort()).toEqual([frame, first, second, inside].sort());

    expect(exportRegion(placed(doc), new Set([frame]))).toEqual({
      x: -24,
      y: -24,
      width: FRAME_WIDTH + 48,
      height: FRAME_HEIGHT + 48,
    });
  });
});

describe('pixelRatio', () => {
  it('is two for a board of ordinary size', () => {
    expect(pixelRatio({ width: 3000, height: 2000 })).toBe(2);
  });

  it('keeps a long board within the side every browser can draw', () => {
    expect(pixelRatio({ width: 16_384, height: 1000 })).toBe(0.5);
  });

  it('keeps a large board within the pixels every browser can hold', () => {
    const ratio = pixelRatio({ width: 6000, height: 6000 });
    expect(6000 * ratio * 6000 * ratio).toBeLessThanOrEqual(32 * 1024 * 1024 + 1);
    expect(ratio).toBeLessThan(1);
  });
});
