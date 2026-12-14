import { describe, expect, it } from 'vitest';
import type { Point, Rect } from './geometry';
import {
  centreOf,
  degreesOf,
  edgeDistance,
  footprint,
  resizeCursor,
  resizedInPlace,
  rotated,
  settledRotation,
  steppedRotation,
  unrotated,
} from './rotation';

const radians = (degrees: number) => (degrees * Math.PI) / 180;
const card: Rect = { x: 100, y: 50, width: 200, height: 100 };

const expectPoint = (actual: Point, expected: Point) => {
  expect(actual.x).toBeCloseTo(expected.x, 6);
  expect(actual.y).toBeCloseTo(expected.y, 6);
};

describe('footprint', () => {
  it('is the card itself while it is straight', () => {
    expect(footprint(card)).toBe(card);
    const straight = { ...card, rotation: 0 };
    expect(footprint(straight)).toBe(straight);
  });

  it('swaps width and height after a quarter turn, about the same middle', () => {
    const box = footprint({ ...card, rotation: radians(90) });

    expectPoint(centreOf(box), centreOf(card));
    expect(box.width).toBeCloseTo(100, 6);
    expect(box.height).toBeCloseTo(200, 6);
  });

  it('holds all four corners at any angle', () => {
    for (const degrees of [15, 45, 110, -30, 179]) {
      const rotation = radians(degrees);
      const box = footprint({ ...card, rotation });
      for (const corner of [
        { x: 100, y: 50 },
        { x: 300, y: 50 },
        { x: 300, y: 150 },
        { x: 100, y: 150 },
      ]) {
        const at = rotated(corner, centreOf(card), rotation);
        expect(at.x).toBeGreaterThanOrEqual(box.x - 1e-6);
        expect(at.x).toBeLessThanOrEqual(box.x + box.width + 1e-6);
        expect(at.y).toBeGreaterThanOrEqual(box.y - 1e-6);
        expect(at.y).toBeLessThanOrEqual(box.y + box.height + 1e-6);
      }
    }
  });
});

describe('unrotated', () => {
  it('brings a drawn corner back to where it is stored', () => {
    const rotation = radians(37);
    const drawn = rotated({ x: 100, y: 50 }, centreOf(card), rotation);

    expectPoint(unrotated({ ...card, rotation }, drawn), { x: 100, y: 50 });
  });
});

describe('edgeDistance', () => {
  it('is half the side it crosses', () => {
    expect(edgeDistance(card, { x: 1, y: 0 })).toBe(100);
    expect(edgeDistance(card, { x: 0, y: -1 })).toBe(50);
    expect(edgeDistance({ ...card, rotation: radians(90) }, { x: 1, y: 0 })).toBeCloseTo(50, 6);
  });
});

describe('resizedInPlace', () => {
  it('keeps the drawn top left corner where it was', () => {
    for (const degrees of [0, 30, 90, -135]) {
      const rotation = radians(degrees);
      const before = { ...card, rotation };
      const size = { width: 320, height: 140 };
      const after = { ...resizedInPlace(before, size), ...size, rotation };

      expectPoint(
        rotated(after, centreOf(after), rotation),
        rotated(before, centreOf(before), rotation),
      );
    }
  });
});

describe('settledRotation', () => {
  it('settles on a right angle when close to one, and is free elsewhere', () => {
    expect(settledRotation(radians(2), false)).toBe(0);
    expect(degreesOf(settledRotation(radians(88), false))).toBe(90);
    expect(settledRotation(radians(37.5), false)).toBeCloseTo(radians(37.5), 9);
  });

  it('goes by 15 degrees in steps', () => {
    expect(degreesOf(settledRotation(radians(37), true))).toBe(30);
    expect(degreesOf(settledRotation(radians(38), true))).toBe(45);
  });

  it('stays within half a turn either way, so a full turn is straight again', () => {
    expect(settledRotation(radians(361), false)).toBe(0);
    expect(degreesOf(settledRotation(radians(200), false))).toBe(-160);
    expect(degreesOf(settledRotation(radians(-180), false))).toBe(180);
    expect(Object.is(settledRotation(radians(-1), false), 0)).toBe(true);
  });
});

describe('steppedRotation', () => {
  it('moves by whole degrees', () => {
    expect(degreesOf(steppedRotation(radians(37.4), 1))).toBe(38);
    expect(degreesOf(steppedRotation(radians(180), 1))).toBe(-179);
    expect(steppedRotation(radians(15), -15)).toBe(0);
  });
});

describe('resizeCursor', () => {
  it('follows the corner around', () => {
    expect(resizeCursor(0)).toBe('nwse-resize');
    expect(resizeCursor(radians(45))).toBe('ns-resize');
    expect(resizeCursor(radians(90))).toBe('nesw-resize');
    expect(resizeCursor(radians(-45))).toBe('ew-resize');
    expect(resizeCursor(radians(180))).toBe('nwse-resize');
  });
});
