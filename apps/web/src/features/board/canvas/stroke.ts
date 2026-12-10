import { getStroke } from 'perfect-freehand';
import type { Point, Rect } from './geometry';

// Samples are packed flat: x, y, pressure for each point.
export const SAMPLE_STRIDE = 3;

export type StrokeTool = 'pen' | 'marker' | 'highlighter';

export type PressureSource = 'device' | 'velocity';

export type Stroke = {
  tool: StrokeTool;
  color: string;
  size: number;
  pressureFrom: PressureSource;
  // Board units while being drawn, element units once on the board.
  points: readonly number[];
};

export const sampleCount = (points: readonly number[]): number =>
  Math.floor(points.length / SAMPLE_STRIDE);

export const sampleAt = (points: readonly number[], index: number): Point => ({
  x: points[index * SAMPLE_STRIDE] ?? 0,
  y: points[index * SAMPLE_STRIDE + 1] ?? 0,
});

const pressureAt = (points: readonly number[], index: number): number =>
  points[index * SAMPLE_STRIDE + 2] ?? 0.5;

const SHAPE: Record<
  StrokeTool,
  { thinning: number; smoothing: number; streamline: number; cap: boolean }
> = {
  pen: { thinning: 0.55, smoothing: 0.55, streamline: 0.28, cap: true },
  marker: { thinning: 0, smoothing: 0.5, streamline: 0.28, cap: false },
  highlighter: { thinning: 0, smoothing: 0.5, streamline: 0.36, cap: false },
};

// In board units.
const SPLINE_STEP = 2.5;

const MAX_SPLINE_STEPS_PER_SEGMENT = 96;

const CENTRIPETAL_KNOT_EXPONENT = 0.5;

const knotAfter = (previous: number, from: Point, to: Point): number =>
  previous + Math.max(Math.hypot(to.x - from.x, to.y - from.y) ** CENTRIPETAL_KNOT_EXPONENT, 1e-6);

const interpolateByKnot = (
  from: Point,
  to: Point,
  fromKnot: number,
  toKnot: number,
  t: number,
): Point => {
  const span = toKnot - fromKnot;
  if (span === 0) return from;

  const toward = (t - fromKnot) / span;
  return { x: from.x + (to.x - from.x) * toward, y: from.y + (to.y - from.y) * toward };
};

export const splinePoints = (points: readonly number[]): number[][] => {
  const count = sampleCount(points);
  if (count === 0) return [];

  const clampIndex = (index: number): number => Math.min(Math.max(index, 0), count - 1);
  const at = (index: number): Point => sampleAt(points, clampIndex(index));
  const force = (index: number): number => pressureAt(points, clampIndex(index));

  const first = at(0);
  const densePoints: number[][] = [[first.x, first.y, force(0)]];

  for (let index = 0; index < count - 1; index += 1) {
    const p0 = at(index - 1);
    const p1 = at(index);
    const p2 = at(index + 1);
    const p3 = at(index + 2);

    const t0 = 0;
    const t1 = knotAfter(t0, p0, p1);
    const t2 = knotAfter(t1, p1, p2);
    const t3 = knotAfter(t2, p2, p3);

    const span = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const steps = Math.min(
      MAX_SPLINE_STEPS_PER_SEGMENT,
      Math.max(1, Math.ceil(span / SPLINE_STEP)),
    );

    for (let step = 1; step <= steps; step += 1) {
      const toward = step / steps;
      const t = t1 + (t2 - t1) * toward;

      // Barry-Goldman evaluation of the Catmull-Rom segment between p1 and p2.
      const a1 = interpolateByKnot(p0, p1, t0, t1, t);
      const a2 = interpolateByKnot(p1, p2, t1, t2, t);
      const a3 = interpolateByKnot(p2, p3, t2, t3, t);
      const b1 = interpolateByKnot(a1, a2, t0, t2, t);
      const b2 = interpolateByKnot(a2, a3, t1, t3, t);
      const on = interpolateByKnot(b1, b2, t1, t2, t);

      densePoints.push([on.x, on.y, force(index) + (force(index + 1) - force(index)) * toward]);
    }
  }

  return densePoints;
};

export const HIGHLIGHTER_OPACITY = 0.38;

export const MARKER_OPACITY = 0.85;

export const strokeOpacity = (tool: StrokeTool): number =>
  tool === 'highlighter' ? HIGHLIGHTER_OPACITY : tool === 'marker' ? MARKER_OPACITY : 1;

export const strokeOutline = (stroke: Stroke, finished: boolean): number[][] => {
  const shape = SHAPE[stroke.tool];

  return getStroke(splinePoints(stroke.points), {
    size: stroke.size,
    thinning: shape.thinning,
    smoothing: shape.smoothing,
    streamline: shape.streamline,
    // perfect-freehand would read the even spacing of the resampled points as a constant speed.
    simulatePressure: false,
    last: finished,
    start: { cap: shape.cap },
    end: { cap: shape.cap },
  });
};

const roundToHundredths = (value: number): number => Math.round(value * 100) / 100;

type Outline = readonly (readonly number[])[];

const cornerAt = (outline: Outline, index: number): Point => {
  const corner = outline[index] ?? [];
  return { x: corner[0] ?? 0, y: corner[1] ?? 0 };
};

export const outlinePath = (outline: Outline): string => {
  if (outline.length < 4) return '';

  const first = cornerAt(outline, 0);
  const second = cornerAt(outline, 1);
  const third = cornerAt(outline, 2);

  let path = `M${roundToHundredths(first.x)},${roundToHundredths(first.y)}`;
  path += ` Q${roundToHundredths(second.x)},${roundToHundredths(second.y)}`;
  path += ` ${roundToHundredths((second.x + third.x) / 2)},${roundToHundredths((second.y + third.y) / 2)} T`;

  for (let index = 2; index < outline.length - 1; index += 1) {
    const from = cornerAt(outline, index);
    const to = cornerAt(outline, index + 1);
    path += ` ${roundToHundredths((from.x + to.x) / 2)},${roundToHundredths((from.y + to.y) / 2)}`;
  }

  return `${path} Z`;
};

export const strokePath = (stroke: Stroke, finished: boolean): string =>
  outlinePath(strokeOutline(stroke, finished));

export const strokeBox = (stroke: Stroke): Rect | null => {
  const outline = strokeOutline(stroke, true);
  if (outline.length === 0) return null;

  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;

  for (let index = 0; index < outline.length; index += 1) {
    const { x, y } = cornerAt(outline, index);
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }

  return { x: left, y: top, width: right - left, height: bottom - top };
};

export const translatePoints = (points: readonly number[], dx: number, dy: number): number[] => {
  const moved: number[] = [];

  for (let index = 0; index < sampleCount(points); index += 1) {
    const { x, y } = sampleAt(points, index);
    moved.push(roundToHundredths(x + dx), roundToHundredths(y + dy), pressureAt(points, index));
  }

  return moved;
};

const distanceToSegment = (point: Point, from: Point, to: Point): number => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const lengthSquared = dx * dx + dy * dy;
  const along =
    lengthSquared === 0
      ? 0
      : Math.max(
          0,
          Math.min(1, ((point.x - from.x) * dx + (point.y - from.y) * dy) / lengthSquared),
        );

  return Math.hypot(point.x - (from.x + along * dx), point.y - (from.y + along * dy));
};

/** Ramer-Douglas-Peucker, iterative so that a long stroke cannot overflow the stack. */
export const simplifyStroke = (points: readonly number[], tolerance: number): number[] => {
  const count = sampleCount(points);
  if (count < 3) return [...points];

  const kept = new Uint8Array(count);
  kept[0] = 1;
  kept[count - 1] = 1;

  const pending: [number, number][] = [[0, count - 1]];
  while (pending.length > 0) {
    const [first, last] = pending.pop() ?? [0, 0];
    const from = sampleAt(points, first);
    const to = sampleAt(points, last);

    let furthestDistance = tolerance;
    let furthestIndex = -1;
    for (let index = first + 1; index < last; index += 1) {
      const distance = distanceToSegment(sampleAt(points, index), from, to);
      if (distance > furthestDistance) {
        furthestDistance = distance;
        furthestIndex = index;
      }
    }

    if (furthestIndex === -1) continue;
    kept[furthestIndex] = 1;
    pending.push([first, furthestIndex], [furthestIndex, last]);
  }

  const simplified: number[] = [];
  for (let index = 0; index < count; index += 1) {
    if (kept[index] !== 1) continue;
    const { x, y } = sampleAt(points, index);
    simplified.push(x, y, pressureAt(points, index));
  }

  return simplified;
};

/** Measured from the centreline: the caller adds half the stroke's width to reach. */
export const strokeReaches = (points: readonly number[], point: Point, reach: number): boolean => {
  const count = sampleCount(points);
  if (count === 0) return false;

  const first = sampleAt(points, 0);
  if (count === 1) return Math.hypot(point.x - first.x, point.y - first.y) <= reach;

  for (let index = 0; index < count - 1; index += 1) {
    const distance = distanceToSegment(point, sampleAt(points, index), sampleAt(points, index + 1));
    if (distance <= reach) return true;
  }

  return false;
};
