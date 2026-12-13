import type { ElementId } from '@moodynote/shared-types';
import { describe, expect, it } from 'vitest';
import { alignedTo, distributedAlong } from './arrange';
import type { CanvasElement } from './elements';

const id = (index: number): ElementId => `0000000${index}-0000-4000-8000-000000000000` as ElementId;

const at = (index: number, x: number, y: number, width = 100, height = 100): CanvasElement =>
  ({ id: id(index), x, y, width, height }) as CanvasElement;

describe('alignedTo', () => {
  it('lines up a rotated card by what is drawn of it', () => {
    const upright = { ...at(1, 100, 100, 200, 100), rotation: Math.PI / 2 };

    expect(alignedTo([at(2, 0, 0), upright], 'left')).toEqual([{ id: id(1), x: -50, y: 100 }]);
  });

  it('brings everything to the leftmost edge in the selection', () => {
    const moves = alignedTo([at(1, 100, 0), at(2, 400, 200), at(3, 250, 400)], 'left');

    expect(moves).toEqual([
      { id: id(2), x: 100, y: 200 },
      { id: id(3), x: 100, y: 400 },
    ]);
  });

  it('lines up centres, whatever the widths', () => {
    const moves = alignedTo([at(1, 0, 0, 400), at(2, 0, 200, 100)], 'centreX');

    expect(moves).toEqual([{ id: id(2), x: 150, y: 200 }]);
  });

  it('puts bottoms on the lowest edge, taking heights into account', () => {
    const moves = alignedTo([at(1, 0, 0, 100, 300), at(2, 200, 0, 100, 100)], 'bottom');

    expect(moves).toEqual([{ id: id(2), x: 200, y: 200 }]);
  });

  it('aligns the other four the same way', () => {
    const row = [at(1, 0, 0), at(2, 200, 50)];

    expect(alignedTo(row, 'right')).toEqual([{ id: id(1), x: 200, y: 0 }]);
    expect(alignedTo(row, 'top')).toEqual([{ id: id(2), x: 200, y: 0 }]);
    expect(alignedTo(row, 'middleY')).toEqual([
      { id: id(1), x: 0, y: 25 },
      { id: id(2), x: 200, y: 25 },
    ]);
  });

  it('asks for no move at all when they are already aligned', () => {
    expect(alignedTo([at(1, 100, 0), at(2, 100, 300)], 'left')).toEqual([]);
  });

  it('does nothing with nothing selected', () => {
    expect(alignedTo([], 'left')).toEqual([]);
  });
});

describe('distributedAlong', () => {
  it('leaves equal gaps between neighbours and the ends where they are', () => {
    const moves = distributedAlong([at(1, 0, 0), at(2, 300, 0), at(3, 800, 0)], 'horizontal');

    expect(moves).toEqual([{ id: id(2), x: 400, y: 0 }]);
  });

  it('asks for no move when the gaps are already equal', () => {
    expect(distributedAlong([at(1, 0, 0), at(2, 400, 0), at(3, 800, 0)], 'horizontal')).toEqual([]);
  });

  it('measures the air, not the centres, so a wide element does not steal it', () => {
    const moves = distributedAlong(
      [at(1, 0, 0, 100), at(2, 200, 0, 400), at(3, 900, 0, 100)],
      'horizontal',
    );

    expect(moves).toEqual([{ id: id(2), x: 300, y: 0 }]);
  });

  it('sorts by position, not by the order the selection happened to collect them', () => {
    const moves = distributedAlong([at(3, 0, 800), at(1, 0, 0), at(2, 0, 500)], 'vertical');

    expect(moves).toEqual([{ id: id(2), x: 0, y: 400 }]);
  });

  it('does nothing under three, where the ends are everything there is', () => {
    expect(distributedAlong([at(1, 0, 0), at(2, 900, 0)], 'horizontal')).toEqual([]);
  });

  it('overlaps them evenly when there is less room than element', () => {
    const moves = distributedAlong(
      [at(1, 0, 0, 100), at(2, 40, 0, 100), at(3, 100, 0, 100)],
      'horizontal',
    );

    expect(moves).toEqual([{ id: id(2), x: 50, y: 0 }]);
  });
});
