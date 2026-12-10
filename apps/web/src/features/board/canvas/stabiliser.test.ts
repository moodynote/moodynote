import { describe, expect, it } from 'vitest';
import { createStabiliser } from './stabiliser';

describe('createStabiliser', () => {
  it('starts where the hand is', () => {
    const stabiliser = createStabiliser(0.5);
    expect(stabiliser.next({ x: 10, y: 20 }, 0.7, 0)).toEqual({ x: 10, y: 20, pressure: 0.7 });
  });

  it('follows the hand by a fraction of each move, which is what takes the tremor out', () => {
    const stabiliser = createStabiliser(0.5);
    stabiliser.next({ x: 0, y: 0 }, 0.5, 0);
    expect(stabiliser.next({ x: 10, y: 0 }, 0.5, 8)).toMatchObject({ x: 5, y: 0 });
    expect(stabiliser.next({ x: 10, y: 0 }, 0.5, 16)).toMatchObject({ x: 7.5, y: 0 });
  });

  it('ends where the hand let go, not where the filter had reached', () => {
    const stabiliser = createStabiliser(0.5);
    stabiliser.next({ x: 0, y: 0 }, 0.5, 0);
    stabiliser.next({ x: 10, y: 0 }, 0.5, 8);
    expect(stabiliser.finish()).toMatchObject({ x: 10, y: 0 });
  });

  it('gives a mouse a width from its speed: slow is full, a flick is fine', () => {
    const slow = createStabiliser(0);
    slow.next({ x: 0, y: 0 }, null, 0);
    for (let step = 1; step <= 20; step += 1) slow.next({ x: step, y: 0 }, null, step * 16);

    const fast = createStabiliser(0);
    fast.next({ x: 0, y: 0 }, null, 0);
    for (let step = 1; step <= 20; step += 1) fast.next({ x: step * 40, y: 0 }, null, step * 16);

    const slowWidth = slow.finish()?.pressure ?? 0;
    const fastWidth = fast.finish()?.pressure ?? 0;
    expect(slowWidth).toBeGreaterThan(fastWidth);
    expect(fastWidth).toBeGreaterThan(0);
  });

  it('takes a device pressure gradually, so it cannot flicker', () => {
    const stabiliser = createStabiliser(0);
    stabiliser.next({ x: 0, y: 0 }, 0.2, 0);
    const jumped = stabiliser.next({ x: 1, y: 0 }, 1, 8);
    expect(jumped.pressure).toBeGreaterThan(0.2);
    expect(jumped.pressure).toBeLessThan(1);
  });

  it('answers nothing for a hand that never touched', () => {
    expect(createStabiliser().finish()).toBeNull();
  });
});
