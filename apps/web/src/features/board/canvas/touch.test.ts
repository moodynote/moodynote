import { describe, expect, it } from 'vitest';
import { beyondSlop, pinchStep, touchRole } from './touch';

describe('what a finger on the board is for', () => {
  it('leaves the chrome alone, and lets a tool or a selected card have the press', () => {
    expect(touchRole({ onBoard: false, toolInHand: false, elementSelected: null })).toBe('chrome');
    expect(touchRole({ onBoard: true, toolInHand: true, elementSelected: null })).toBe('pass');
    expect(touchRole({ onBoard: true, toolInHand: false, elementSelected: true })).toBe('pass');
  });

  it('lets a handle of the selected card have the press', () => {
    expect(
      touchRole({ onBoard: true, onHandle: true, toolInHand: false, elementSelected: null }),
    ).toBe('pass');
  });

  it('takes the empty canvas and a card not selected, which it pans across', () => {
    expect(touchRole({ onBoard: true, toolInHand: false, elementSelected: null })).toBe('board');
    expect(touchRole({ onBoard: true, toolInHand: false, elementSelected: false })).toBe('board');
  });

  it('counts a finger as moving once it has wandered past the slop', () => {
    expect(beyondSlop({ x: 0, y: 0 }, { x: 6, y: 5 })).toBe(false);
    expect(beyondSlop({ x: 0, y: 0 }, { x: 9, y: 0 })).toBe(true);
  });
});

describe('two fingers', () => {
  it('carry the point between them, and zoom by how far apart they have gone', () => {
    const step = pinchStep(
      [
        { x: 100, y: 100 },
        { x: 200, y: 100 },
      ],
      [
        { x: 80, y: 120 },
        { x: 280, y: 120 },
      ],
    );
    expect(step).toEqual({ from: { x: 150, y: 100 }, to: { x: 180, y: 120 }, ratio: 2 });
  });

  it('zoom nothing when they start on one spot', () => {
    const step = pinchStep(
      [
        { x: 50, y: 50 },
        { x: 50, y: 50 },
      ],
      [
        { x: 40, y: 50 },
        { x: 60, y: 50 },
      ],
    );
    expect(step.ratio).toBe(1);
  });
});
