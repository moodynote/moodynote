import type { Point, Rect } from './geometry';

// Edge and centre guides: at lies on the axis, from and to run across it.
// Gap guides: from and to run along the axis, at lies across it.
export type Guide = {
  kind: 'edge' | 'centre' | 'gap';
  axis: 'x' | 'y';
  at: number;
  from: number;
  to: number;
};

export const ALIGN_REACH_PX = 6;

const linesOf = (start: number, extent: number): number[] => [
  start,
  start + extent / 2,
  start + extent,
];

type Fit = { delta: number; at: number; centre: boolean };

const closestFit = (boxLines: number[], neighbourLines: number[], reach: number): Fit | null => {
  let best: Fit | null = null;
  boxLines.forEach((line, index) => {
    for (const other of neighbourLines) {
      const delta = other - line;
      if (Math.abs(delta) < reach && (best === null || Math.abs(delta) < Math.abs(best.delta))) {
        best = { delta, at: other, centre: index === 1 };
      }
    }
  });
  return best;
};

type Span = { start: number; end: number; crossStart: number; crossEnd: number };

const spanOf = (rect: Rect, axis: 'x' | 'y'): Span =>
  axis === 'x'
    ? {
        start: rect.x,
        end: rect.x + rect.width,
        crossStart: rect.y,
        crossEnd: rect.y + rect.height,
      }
    : {
        start: rect.y,
        end: rect.y + rect.height,
        crossStart: rect.x,
        crossEnd: rect.x + rect.width,
      };

type Spacing = { delta: number; gaps: [number, number][] };

const spacingFit = (box: Span, others: readonly Span[], reach: number): Spacing | null => {
  const rowNeighbours = others
    .filter((other) => other.crossStart < box.crossEnd && box.crossStart < other.crossEnd)
    .sort((a, b) => a.start - b.start);
  const size = box.end - box.start;
  let best: Spacing | null = null;

  const consider = (start: number, gaps: [number, number][]) => {
    const delta = start - box.start;
    if (Math.abs(delta) < reach && (best === null || Math.abs(delta) < Math.abs(best.delta))) {
      best = { delta, gaps };
    }
  };

  for (let index = 0; index < rowNeighbours.length - 1; index += 1) {
    const before = rowNeighbours[index];
    const after = rowNeighbours[index + 1];
    if (before === undefined || after === undefined) continue;
    const gap = after.start - before.end;
    if (gap <= 0) continue;

    consider(after.end + gap, [
      [before.end, after.start],
      [after.end, after.end + gap],
    ]);
    consider(before.start - gap - size, [
      [before.start - gap, before.start],
      [before.end, after.start],
    ]);

    const room = after.start - before.end;
    if (room > size) {
      const air = (room - size) / 2;
      consider(before.end + air, [
        [before.end, before.end + air],
        [before.end + air + size, after.start],
      ]);
    }
  }

  return best;
};

export const alignedToNeighbours = (
  box: Rect,
  others: readonly Rect[],
  reach: number,
): { x: number | null; y: number | null; guides: Guide[] } => {
  const fitX = closestFit(
    linesOf(box.x, box.width),
    others.flatMap((other) => linesOf(other.x, other.width)),
    reach,
  );
  const fitY = closestFit(
    linesOf(box.y, box.height),
    others.flatMap((other) => linesOf(other.y, other.height)),
    reach,
  );
  const spans = (axis: 'x' | 'y') => others.map((other) => spanOf(other, axis));
  const spaceX = fitX === null ? spacingFit(spanOf(box, 'x'), spans('x'), reach) : null;
  const spaceY = fitY === null ? spacingFit(spanOf(box, 'y'), spans('y'), reach) : null;

  const x = fitX !== null ? box.x + fitX.delta : spaceX !== null ? box.x + spaceX.delta : null;
  const y = fitY !== null ? box.y + fitY.delta : spaceY !== null ? box.y + spaceY.delta : null;
  const landed: Rect = { ...box, x: x ?? box.x, y: y ?? box.y };
  const guides: Guide[] = [];

  if (fitX !== null) {
    const onLine = [
      landed,
      ...others.filter((other) =>
        linesOf(other.x, other.width).some((line) => Math.abs(line - fitX.at) < 0.5),
      ),
    ];
    guides.push({
      kind: fitX.centre ? 'centre' : 'edge',
      axis: 'x',
      at: fitX.at,
      from: Math.min(...onLine.map((rect) => rect.y)),
      to: Math.max(...onLine.map((rect) => rect.y + rect.height)),
    });
  }
  if (fitY !== null) {
    const onLine = [
      landed,
      ...others.filter((other) =>
        linesOf(other.y, other.height).some((line) => Math.abs(line - fitY.at) < 0.5),
      ),
    ];
    guides.push({
      kind: fitY.centre ? 'centre' : 'edge',
      axis: 'y',
      at: fitY.at,
      from: Math.min(...onLine.map((rect) => rect.x)),
      to: Math.max(...onLine.map((rect) => rect.x + rect.width)),
    });
  }
  if (spaceX !== null) {
    for (const [from, to] of spaceX.gaps) {
      guides.push({ kind: 'gap', axis: 'x', at: landed.y + landed.height / 2, from, to });
    }
  }
  if (spaceY !== null) {
    for (const [from, to] of spaceY.gaps) {
      guides.push({ kind: 'gap', axis: 'y', at: landed.x + landed.width / 2, from, to });
    }
  }

  return { x, y, guides };
};

export const settle = (
  box: Rect,
  aligned: { x: number | null; y: number | null },
  fallback: (value: number) => number,
): Point => ({
  x: aligned.x ?? fallback(box.x),
  y: aligned.y ?? fallback(box.y),
});
