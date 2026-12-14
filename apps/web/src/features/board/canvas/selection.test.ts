import type { ElementId } from '@moodynote/shared-types';
import { describe, expect, it } from 'vitest';
import type { CanvasElement } from './elements';
import {
  elementsWithin,
  outlineBox,
  selectionBounds,
  toggleSelection,
  withSelection,
} from './selection';

const id = (index: number): ElementId => `0000000${index}-0000-4000-8000-000000000000` as ElementId;

const at = (index: number, x: number, y: number, width = 100, height = 100): CanvasElement =>
  ({ id: id(index), x, y, width, height }) as CanvasElement;

describe('toggleSelection', () => {
  it('replaces the selection on a plain press', () => {
    expect(toggleSelection([id(1), id(2)], id(3), false)).toEqual([id(3)]);
  });

  it('adds with Shift', () => {
    expect(toggleSelection([id(1)], id(2), true)).toEqual([id(1), id(2)]);
  });

  it('takes away with Shift, which is the only way out of a selection of twenty', () => {
    expect(toggleSelection([id(1), id(2)], id(2), true)).toEqual([id(1)]);
  });
});

describe('elementsWithin', () => {
  const elements = [at(1, 0, 0), at(2, 300, 0), at(3, 0, 300)];

  it('takes an element the rectangle visibly covers, without needing to swallow it whole', () => {
    expect(elementsWithin(elements, { x: -40, y: -40, width: 100, height: 100 })).toEqual([id(1)]);
  });

  it('leaves an element it only grazes', () => {
    expect(elementsWithin(elements, { x: -50, y: -50, width: 100, height: 100 })).toEqual([]);
  });

  it('takes several at once, in render order', () => {
    expect(elementsWithin(elements, { x: -10, y: -10, width: 420, height: 420 })).toEqual([
      id(1),
      id(2),
      id(3),
    ]);
  });

  it('leaves what it only touches along an edge', () => {
    expect(elementsWithin(elements, { x: -100, y: 0, width: 100, height: 100 })).toEqual([]);
  });

  it('catches nothing where there is nothing', () => {
    expect(elementsWithin(elements, { x: 150, y: 150, width: 100, height: 100 })).toEqual([]);
  });
});

describe('withSelection', () => {
  it('adds what is new without repeating what was already there', () => {
    expect(withSelection([id(1), id(2)], [id(2), id(3)])).toEqual([id(1), id(2), id(3)]);
  });
});

describe('outlineBox', () => {
  const box = { x: 100, y: 100, width: 200, height: 150 };
  const ELEMENT_OUTLINE_EXTENT = 4;

  const airOver = (viewport: { x: number; y: number; scale: number }): number => {
    const drawn = outlineBox(box, viewport);
    const elementOutlineLeft =
      box.x * viewport.scale + viewport.x - ELEMENT_OUTLINE_EXTENT * viewport.scale;
    return elementOutlineLeft - drawn.left;
  };

  it('leaves air over an element outline in proportion to it', () => {
    expect(airOver({ x: 0, y: 0, scale: 1 })).toBe(4);
    expect(airOver({ x: 0, y: 0, scale: 3 })).toBe(12);
  });

  it('never leaves less than four pixels, however far out the board is zoomed', () => {
    expect(airOver({ x: -240, y: 90, scale: 0.25 })).toBe(4);
  });

  it('surrounds the group, pan included', () => {
    expect(outlineBox(box, { x: 40, y: 20, scale: 1 })).toEqual({
      left: 132,
      top: 112,
      width: 216,
      height: 166,
    });
  });
});

describe('selectionBounds', () => {
  it('holds a rotated card as it is drawn', () => {
    const upright = { ...at(1, 100, 100, 200, 100), rotation: Math.PI / 2 };
    const box = selectionBounds([upright], [id(1)]);

    expect(box?.x).toBeCloseTo(150, 6);
    expect(box?.y).toBeCloseTo(50, 6);
    expect(box?.width).toBeCloseTo(100, 6);
    expect(box?.height).toBeCloseTo(200, 6);
  });

  it('is the box around everything selected', () => {
    const box = selectionBounds([at(1, 100, 100), at(2, 400, 160)], [id(1), id(2)]);

    expect(box).toEqual({ x: 100, y: 100, width: 400, height: 160 });
  });

  it('ignores an id whose element another client has deleted', () => {
    expect(selectionBounds([at(1, 100, 100)], [id(1), id(9)])).toEqual({
      x: 100,
      y: 100,
      width: 100,
      height: 100,
    });
  });

  it('is nothing when the selection is empty, or entirely gone', () => {
    expect(selectionBounds([at(1, 0, 0)], [])).toBeNull();
    expect(selectionBounds([at(1, 0, 0)], [id(9)])).toBeNull();
  });
});
