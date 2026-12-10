import { describe, expect, it } from 'vitest';
import { SMOOTH_MS, cubicBezier, glideAt, glideDone, glideTo } from './smooth';

describe('another hand moving smoothly', () => {
  it('starts at rest where it is first heard', () => {
    const glide = glideTo(undefined, { x: 10, y: 20 }, 1_000);
    expect(glideAt(glide, 1_000)).toEqual({ x: 10, y: 20 });
    expect(glideDone(glide, 1_000)).toBe(true);
  });

  it('travels to a new place over the smoothing time', () => {
    const resting = glideTo(undefined, { x: 0, y: 0 }, 1_000);
    const moving = glideTo(resting, { x: 100, y: 50 }, 1_000);
    expect(glideAt(moving, 1_000)).toEqual({ x: 0, y: 0 });
    expect(glideAt(moving, 1_000 + SMOOTH_MS / 2)).toEqual({ x: 50, y: 25 });
    expect(glideDone(moving, 1_000 + SMOOTH_MS / 2)).toBe(false);
    expect(glideAt(moving, 1_000 + SMOOTH_MS * 2)).toEqual({ x: 100, y: 50 });
    expect(glideDone(moving, 1_000 + SMOOTH_MS)).toBe(true);
  });

  it('bends towards a place heard mid-way instead of jumping', () => {
    const moving = glideTo(glideTo(undefined, { x: 0, y: 0 }, 0), { x: 100, y: 0 }, 0);
    const bent = glideTo(moving, { x: 100, y: 100 }, SMOOTH_MS / 2);
    expect(glideAt(bent, SMOOTH_MS / 2)).toEqual({ x: 50, y: 0 });
    expect(glideAt(bent, SMOOTH_MS * 1.5)).toEqual({ x: 100, y: 100 });
  });

  it('leaves a glide alone when told the place it is already going to', () => {
    const moving = glideTo(glideTo(undefined, { x: 0, y: 0 }, 0), { x: 100, y: 0 }, 0);
    expect(glideTo(moving, { x: 100, y: 0 }, 40)).toBe(moving);
  });
});

describe('the easing of a move drawn from script', () => {
  const easeInOut = cubicBezier(0.65, 0, 0.35, 1);

  it('starts at nothing and ends at all of it', () => {
    expect(easeInOut(0)).toBe(0);
    expect(easeInOut(1)).toBe(1);
    expect(easeInOut(-0.5)).toBe(0);
    expect(easeInOut(2)).toBe(1);
  });

  it('is halfway at half its time when the curve is symmetric', () => {
    expect(easeInOut(0.5)).toBeCloseTo(0.5, 4);
  });

  it('never goes backwards on a curve that eases in and out', () => {
    let last = 0;
    for (let step = 1; step <= 100; step += 1) {
      const eased = easeInOut(step / 100);
      expect(eased).toBeGreaterThanOrEqual(last);
      last = eased;
    }
  });

  it('is slow at both ends and fast in the middle', () => {
    expect(easeInOut(0.1)).toBeLessThan(0.05);
    expect(easeInOut(0.9)).toBeGreaterThan(0.95);
  });

  it('draws a straight line for the bezier that is one', () => {
    const straight = cubicBezier(0, 0, 1, 1);
    for (const at of [0.1, 0.25, 0.5, 0.75, 0.9]) expect(straight(at)).toBeCloseTo(at, 4);
  });
});
