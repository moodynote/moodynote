import type { Point } from './geometry';

export const SMOOTH_MS = 100;

export type Glide = { from: Point; to: Point; start: number };

const glideProgress = (glide: Glide, now: number): number =>
  Math.min(1, Math.max(0, (now - glide.start) / SMOOTH_MS));

export const glideAt = (glide: Glide, now: number): Point => {
  const fraction = glideProgress(glide, now);
  return {
    x: glide.from.x + (glide.to.x - glide.from.x) * fraction,
    y: glide.from.y + (glide.to.y - glide.from.y) * fraction,
  };
};

export const glideDone = (glide: Glide, now: number): boolean => glideProgress(glide, now) >= 1;

export const glideTo = (glide: Glide | undefined, target: Point, now: number): Glide => {
  if (glide === undefined) return { from: target, to: target, start: now - SMOOTH_MS };
  if (glide.to.x === target.x && glide.to.y === target.y) return glide;
  return { from: glideAt(glide, now), to: target, start: now };
};

export const cubicBezier = (
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): ((progress: number) => number) => {
  const axisPolynomial = (a: number, b: number) => {
    const cubed = 1 + 3 * a - 3 * b;
    const squared = 3 * b - 6 * a;
    const linear = 3 * a;
    return {
      at: (t: number) => ((cubed * t + squared) * t + linear) * t,
      slope: (t: number) => (3 * cubed * t + 2 * squared) * t + linear,
    };
  };
  const x = axisPolynomial(x1, x2);
  const y = axisPolynomial(y1, y2);

  return (progress) => {
    if (progress <= 0) return 0;
    if (progress >= 1) return 1;

    // Newton's method first, then bisection where the curve is too flat for it.
    let t = progress;
    for (let step = 0; step < 8; step += 1) {
      const offset = x.at(t) - progress;
      if (Math.abs(offset) < 1e-6) return y.at(t);
      const slope = x.slope(t);
      if (Math.abs(slope) < 1e-6) break;
      t -= offset / slope;
    }

    let low = 0;
    let high = 1;
    t = progress;
    for (let step = 0; step < 32 && Math.abs(x.at(t) - progress) >= 1e-6; step += 1) {
      if (x.at(t) < progress) low = t;
      else high = t;
      t = (low + high) / 2;
    }
    return y.at(t);
  };
};
