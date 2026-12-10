import { describe, expect, it } from 'vitest';
import { LASER_TAIL_MS } from '../laser';
import { takeMoves } from './use-laser';

describe('the moves a pressed laser takes in', () => {
  const pressed = { points: [{ x: 0, y: 0, at: 1_000 }], steadyPoint: { x: 0, y: 0 } };

  it('adds a point for a move that went far enough, and none for one that did not', () => {
    const far = takeMoves(pressed, [{ at: { x: 40, y: 0 }, time: 1_020 }], 1, 1_020);
    expect(far.points).toHaveLength(2);

    const near = takeMoves(pressed, [{ at: { x: 1, y: 0 }, time: 1_020 }], 1, 1_020);
    expect(near.points).toBe(pressed.points);
  });

  it('leaves out a move off the canvas', () => {
    const off = takeMoves(pressed, [{ at: null, time: 1_020 }], 1, 1_020);

    expect(off).toEqual(pressed);
  });

  it('starts again from the hand when the screen was held up for longer than a tail', () => {
    const late = 1_000 + LASER_TAIL_MS + 50;
    const held = takeMoves(pressed, [{ at: { x: 40, y: 0 }, time: 1_010 }], 1, late);
    expect(held.points).toEqual([]);

    const next = takeMoves(held, [{ at: { x: 80, y: 0 }, time: late + 20 }], 1, late + 20);
    expect(next.points).toHaveLength(1);
    expect(next.points[0]?.at).toBe(late + 20);
  });
});
