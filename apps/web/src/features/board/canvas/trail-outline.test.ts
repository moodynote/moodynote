import { describe, expect, it } from 'vitest';
import { outlineOf, smoothPathOf, type OutlinePoint } from './trail-outline';

const xs = (outline: readonly (readonly [number, number])[]) => outline.map(([x]) => x);
const ys = (outline: readonly (readonly [number, number])[]) => outline.map(([, y]) => y);

describe('the outline of a line that narrows', () => {
  it('is nothing for no points, or for points that have all narrowed to nothing', () => {
    expect(outlineOf([])).toEqual([]);
    expect(
      outlineOf([
        { x: 0, y: 0, r: 0 },
        { x: 10, y: 0, r: 0 },
      ]),
    ).toEqual([]);
  });

  it('is a round dot for a line of one point', () => {
    const outline = outlineOf([{ x: 5, y: 5, r: 2 }]);

    expect(outline.length).toBeGreaterThan(8);
    for (const [x, y] of outline) expect(Math.hypot(x - 5, y - 5)).toBeCloseTo(2);
  });

  it('runs from the point of the tail to round past the head, no wider than the head', () => {
    const outline = outlineOf([
      { x: 0, y: 0, r: 0 },
      { x: 50, y: 0, r: 1 },
      { x: 100, y: 0, r: 2 },
    ]);

    expect(Math.min(...xs(outline))).toBeCloseTo(0);
    expect(Math.max(...xs(outline))).toBeCloseTo(102);
    expect(Math.max(...ys(outline).map(Math.abs))).toBeCloseTo(2);
  });

  it('starts where the line is seen: the narrowed tail is left out but its last point', () => {
    const line: OutlinePoint[] = [
      { x: 0, y: 0, r: 0 },
      { x: 10, y: 0, r: 0 },
      { x: 20, y: 0, r: 0 },
      { x: 30, y: 0, r: 1 },
      { x: 40, y: 0, r: 2 },
    ];

    expect(Math.min(...xs(outlineOf(line)))).toBeCloseTo(20);
  });

  it('stays finite through repeated points and a turn straight back', () => {
    const outline = outlineOf([
      { x: 0, y: 0, r: 1 },
      { x: 10, y: 0, r: 1 },
      { x: 10, y: 0, r: 2 },
      { x: 0, y: 0, r: 2 },
    ]);

    expect(outline.length).toBeGreaterThan(0);
    for (const [x, y] of outline) {
      expect(Number.isFinite(x)).toBe(true);
      expect(Number.isFinite(y)).toBe(true);
    }
  });
});

describe('a smooth path through an outline', () => {
  it('is nothing for fewer than three corners', () => {
    expect(smoothPathOf([])).toBe('');
    expect(
      smoothPathOf([
        [0, 0],
        [1, 1],
      ]),
    ).toBe('');
  });

  it('is closed, with one curve for each corner', () => {
    const path = smoothPathOf([
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ]);

    expect(path.startsWith('M0 5')).toBe(true);
    expect(path.endsWith('Z')).toBe(true);
    expect(path.match(/Q/g)).toHaveLength(4);
  });
});
