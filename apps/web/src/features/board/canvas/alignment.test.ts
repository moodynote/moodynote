import { describe, expect, it } from 'vitest';
import { alignedToNeighbours } from './alignment';

const at = (x: number, y: number, width = 100, height = 50) => ({ x, y, width, height });

describe('alignedToNeighbours', () => {
  it('pulls a near edge onto the neighbour it almost touches, and only that axis', () => {
    const result = alignedToNeighbours(at(104, 300), [at(100, 0)], 6);
    expect(result.x).toBe(100);
    expect(result.y).toBeNull();
    expect(result.guides).toEqual([{ kind: 'edge', axis: 'x', at: 100, from: 0, to: 350 }]);
  });

  it('lets the middle catch as readily as an edge, and says it was the middle', () => {
    const result = alignedToNeighbours(at(153, 0), [at(0, 200, 406, 50)], 6);
    expect(result.x).toBe(153);
    expect(result.guides[0]).toMatchObject({ kind: 'centre', at: 203 });
  });

  it('goes to the closer of two candidates rather than the first', () => {
    const result = alignedToNeighbours(at(105, 0), [at(100, 100), at(107, 200)], 6);
    expect(result.x).toBe(107);
  });

  it('runs the guide across every box already on that line', () => {
    const result = alignedToNeighbours(at(102, 500), [at(100, 0), at(100, 200)], 6);
    expect(result.guides).toEqual([{ kind: 'edge', axis: 'x', at: 100, from: 0, to: 550 }]);
  });

  it('holds nothing when nothing is within reach', () => {
    expect(alignedToNeighbours(at(120, 300), [at(100, 0)], 6)).toEqual({
      x: null,
      y: null,
      guides: [],
    });
  });

  it('settles both axes when both have a neighbour', () => {
    const result = alignedToNeighbours(at(103, 52), [at(100, 0), at(400, 50)], 6);
    expect(result.x).toBe(100);
    expect(result.y).toBe(50);
    expect(result.guides.map((guide) => guide.axis)).toEqual(['x', 'y']);
  });

  it('gives the card the same air two neighbours already have, and measures both gaps', () => {
    const result = alignedToNeighbours(at(243, 10), [at(0, 0), at(120, 0)], 6);
    expect(result.x).toBe(240);
    expect(result.y).toBeNull();
    expect(result.guides).toEqual([
      { kind: 'gap', axis: 'x', at: 35, from: 100, to: 120 },
      { kind: 'gap', axis: 'x', at: 35, from: 220, to: 240 },
    ]);
  });

  it('centres a card between two neighbours with equal air on either side', () => {
    const result = alignedToNeighbours(at(203, 10), [at(0, 0), at(400, 0)], 6);
    expect(result.x).toBe(200);
    expect(result.guides.map((guide) => [guide.from, guide.to])).toEqual([
      [100, 200],
      [300, 400],
    ]);
  });

  it('measures spacing only against cards in the same row', () => {
    expect(alignedToNeighbours(at(243, 400), [at(0, 0), at(120, 0)], 6).x).toBeNull();
  });

  it('prefers a line to a spacing when both are within reach', () => {
    const result = alignedToNeighbours(at(243, 0), [at(0, 0), at(120, 0), at(240, 200)], 6);
    expect(result.x).toBe(240);
    expect(result.guides[0]?.kind).toBe('edge');
  });
});
