import { describe, expect, it } from 'vitest';
import {
  outlinePath,
  simplifyStroke,
  splinePoints,
  strokeBox,
  strokeReaches,
  translatePoints,
  type Stroke,
} from './stroke';

const penStroke = (points: number[], size = 20): Stroke => ({
  tool: 'pen',
  color: '#000000',
  size,
  pressureFrom: 'velocity',
  points,
});

describe('simplifyStroke', () => {
  it('drops the samples the line already passes through', () => {
    const straight = [0, 0, 0.5, 10, 0, 0.5, 20, 0, 0.5, 30, 0, 0.5, 40, 0, 0.5];

    expect(simplifyStroke(straight, 0.5)).toEqual([0, 0, 0.5, 40, 0, 0.5]);
  });

  it('keeps a corner, which is the shape rather than the sampling rate', () => {
    const corner = [0, 0, 0.5, 10, 0, 0.5, 20, 0, 0.5, 20, 10, 0.5, 20, 20, 0.5];

    expect(simplifyStroke(corner, 0.5)).toEqual([0, 0, 0.5, 20, 0, 0.5, 20, 20, 0.5]);
  });

  it('keeps a wobble the tolerance does not cover', () => {
    const wobble = [0, 0, 0.5, 10, 4, 0.5, 20, 0, 0.5];

    expect(simplifyStroke(wobble, 0.5)).toEqual(wobble);
    expect(simplifyStroke(wobble, 5)).toEqual([0, 0, 0.5, 20, 0, 0.5]);
  });

  it('leaves a stroke too short to have a middle alone', () => {
    expect(simplifyStroke([3, 4, 1], 10)).toEqual([3, 4, 1]);
    expect(simplifyStroke([3, 4, 1, 9, 9, 1], 10)).toEqual([3, 4, 1, 9, 9, 1]);
  });

  it('keeps the pressure of every sample it keeps', () => {
    const varied = [0, 0, 0.1, 10, 8, 0.9, 20, 0, 0.3];

    expect(simplifyStroke(varied, 0.5)).toEqual(varied);
  });
});

describe('splinePoints', () => {
  it('fills in the gaps a thinned-out stroke leaves behind', () => {
    const sparse = [0, 0, 0.5, 100, 0, 0.5, 200, 100, 0.5];

    const dense = splinePoints(sparse);

    expect(dense.length).toBeGreaterThan(60);
    for (let index = 1; index < dense.length; index += 1) {
      const from = dense[index - 1] ?? [];
      const to = dense[index] ?? [];
      const gap = Math.hypot((to[0] ?? 0) - (from[0] ?? 0), (to[1] ?? 0) - (from[1] ?? 0));
      expect(gap).toBeLessThanOrEqual(4);
    }
  });

  it('passes through the samples rather than near them', () => {
    const corner = [0, 0, 0.5, 100, 0, 0.5, 100, 100, 0.5];

    const dense = splinePoints(corner);

    expect(dense[0]?.slice(0, 2)).toEqual([0, 0]);
    expect(dense[dense.length - 1]?.slice(0, 2)).toEqual([100, 100]);
    expect(dense.some((point) => point[0] === 100 && point[1] === 0)).toBe(true);
  });

  it('leaves a straight run straight', () => {
    const straight = splinePoints([0, 0, 0.5, 60, 0, 0.5, 120, 0, 0.5]);

    for (const point of straight) expect(point[1]).toBeCloseTo(0, 6);
  });

  it('stays inside the turn where the hand slowed into a corner', () => {
    const dense = splinePoints([0, 0, 0.5, 2, 0, 0.5, 2, 120, 0.5]);
    const across = dense.map((point) => point[0] ?? 0);

    expect(Math.max(...across)).toBeLessThan(2 + 2.5);
    expect(Math.min(...across)).toBeGreaterThanOrEqual(0);
  });

  it('carries the pressure across the points it invents', () => {
    const dense = splinePoints([0, 0, 0.2, 100, 0, 0.8]);

    expect(dense[0]?.[2]).toBeCloseTo(0.2);
    expect(dense[dense.length - 1]?.[2]).toBeCloseTo(0.8);
    expect(dense[Math.floor(dense.length / 2)]?.[2]).toBeGreaterThan(0.2);
  });

  it('answers for a tap and for nothing at all', () => {
    expect(splinePoints([])).toEqual([]);
    expect(splinePoints([7, 8, 0.3])).toEqual([[7, 8, 0.3]]);
  });
});

describe('translatePoints', () => {
  it('moves the samples and leaves their pressure alone', () => {
    expect(translatePoints([10, 20, 0.4, 30, 40, 0.8], -10, -20)).toEqual([0, 0, 0.4, 20, 20, 0.8]);
  });
});

describe('strokeBox', () => {
  it('covers the width the ink was laid down at', () => {
    const box = strokeBox(penStroke([0, 0, 0.5, 100, 0, 0.5]));

    expect(box).not.toBeNull();
    expect(box?.height).toBeGreaterThan(4);
    expect(box?.width).toBeGreaterThan(100);
  });

  it('is null for a stroke with no samples in it', () => {
    expect(strokeBox(penStroke([]))).toBeNull();
  });

  it('answers for a single tap, which is a dot rather than nothing', () => {
    const box = strokeBox(penStroke([50, 50, 0.5]));

    expect(box?.width).toBeGreaterThan(0);
    expect(box?.height).toBeGreaterThan(0);
  });
});

describe('outlinePath', () => {
  it('draws nothing from an outline with no area', () => {
    expect(outlinePath([])).toBe('');
    expect(
      outlinePath([
        [0, 0],
        [1, 1],
      ]),
    ).toBe('');
  });

  it('closes what it draws, so the ink is a filled shape and not a line', () => {
    const path = outlinePath([
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ]);

    expect(path.startsWith('M0,0')).toBe(true);
    expect(path.endsWith('Z')).toBe(true);
  });
});

describe('strokeReaches', () => {
  const line = [0, 0, 0.5, 100, 0, 0.5];

  it('is true within reach of the line between two samples', () => {
    expect(strokeReaches(line, { x: 50, y: 3 }, 5)).toBe(true);
  });

  it('is false beyond it', () => {
    expect(strokeReaches(line, { x: 50, y: 30 }, 5)).toBe(false);
  });

  it('does not reach past the ends of the line', () => {
    expect(strokeReaches(line, { x: -30, y: 0 }, 5)).toBe(false);
  });

  it('answers for a stroke of one sample, which is a dot', () => {
    expect(strokeReaches([10, 10, 0.5], { x: 12, y: 10 }, 5)).toBe(true);
    expect(strokeReaches([10, 10, 0.5], { x: 40, y: 10 }, 5)).toBe(false);
  });

  it('is false for a stroke with nothing in it', () => {
    expect(strokeReaches([], { x: 0, y: 0 }, 100)).toBe(false);
  });
});
