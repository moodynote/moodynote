import type { Point } from './geometry';

// Fraction of each movement held back per sample.
export const STREAMLINE = 0.55;

// Board units per millisecond.
const THINNEST_STROKE_SPEED = 1.4;

const LEAST_PRESSURE = 0.18;
const NOMINAL_PRESSURE = 0.5;
const SLOW_PRESSURE = 0.72;
const PRESSURE_FOLLOW = 0.35;

export type Sample = { x: number; y: number; pressure: number };

export type Stabiliser = {
  // Pressure is null for a device that reports none; it is then derived from speed.
  next: (raw: Point, pressure: number | null, time: number) => Sample;
  finish: () => Sample | null;
};

const clamp = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, value));

export const createStabiliser = (streamline = STREAMLINE): Stabiliser => {
  let smoothed: Sample | null = null;
  let lastRaw: Point | null = null;
  let lastTime = 0;

  return {
    next: (raw, pressure, time) => {
      const speed =
        lastRaw === null || time <= lastTime
          ? 0
          : Math.hypot(raw.x - lastRaw.x, raw.y - lastRaw.y) / (time - lastTime);
      const targetPressure =
        pressure ??
        SLOW_PRESSURE -
          (SLOW_PRESSURE - LEAST_PRESSURE) * clamp(speed / THINNEST_STROKE_SPEED, 0, 1);

      lastRaw = raw;
      lastTime = time;

      if (smoothed === null) {
        smoothed = { x: raw.x, y: raw.y, pressure: pressure ?? NOMINAL_PRESSURE };
        return smoothed;
      }

      smoothed = {
        x: smoothed.x + (raw.x - smoothed.x) * (1 - streamline),
        y: smoothed.y + (raw.y - smoothed.y) * (1 - streamline),
        pressure: smoothed.pressure + (targetPressure - smoothed.pressure) * PRESSURE_FOLLOW,
      };
      return smoothed;
    },

    finish: () =>
      lastRaw === null || smoothed === null
        ? null
        : { x: lastRaw.x, y: lastRaw.y, pressure: smoothed.pressure },
  };
};
