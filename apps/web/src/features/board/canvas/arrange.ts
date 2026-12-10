import type { ElementId } from '@moodynote/shared-types';
import type { CanvasElement } from './elements';
import type { Rect } from './geometry';
import { boundsOf } from './selection';

export const ALIGNMENTS = ['left', 'centreX', 'right', 'top', 'middleY', 'bottom'] as const;
export type Alignment = (typeof ALIGNMENTS)[number];

export const DISTRIBUTIONS = ['horizontal', 'vertical'] as const;
export type Distribution = (typeof DISTRIBUTIONS)[number];

export type Placement = { id: ElementId; x: number; y: number };

const placementIfMoved = (element: CanvasElement, x: number, y: number): Placement | null => {
  const at = { x: Math.round(x), y: Math.round(y) };
  return at.x === element.x && at.y === element.y ? null : { id: element.id, ...at };
};

const alignedWithin = (
  box: Rect,
  element: CanvasElement,
  alignment: Alignment,
): { x: number; y: number } => {
  switch (alignment) {
    case 'left':
      return { x: box.x, y: element.y };
    case 'centreX':
      return { x: box.x + (box.width - element.width) / 2, y: element.y };
    case 'right':
      return { x: box.x + box.width - element.width, y: element.y };
    case 'top':
      return { x: element.x, y: box.y };
    case 'middleY':
      return { x: element.x, y: box.y + (box.height - element.height) / 2 };
    case 'bottom':
      return { x: element.x, y: box.y + box.height - element.height };
  }
};

export const alignedTo = (
  elements: readonly CanvasElement[],
  alignment: Alignment,
): readonly Placement[] => {
  const box = boundsOf(elements);
  if (box === null) return [];

  return elements.flatMap((element) => {
    const at = alignedWithin(box, element, alignment);
    const move = placementIfMoved(element, at.x, at.y);
    return move === null ? [] : [move];
  });
};

export const distributedAlong = (
  elements: readonly CanvasElement[],
  along: Distribution,
): readonly Placement[] => {
  if (elements.length < 3) return [];

  const isHorizontal = along === 'horizontal';
  const sizeOf = (element: CanvasElement) => (isHorizontal ? element.width : element.height);
  const startOf = (element: CanvasElement) => (isHorizontal ? element.x : element.y);

  const sorted = [...elements].sort((a, b) => startOf(a) - startOf(b));
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  if (first === undefined || last === undefined) return [];

  const span = startOf(last) + sizeOf(last) - startOf(first);
  const filled = sorted.reduce((total, element) => total + sizeOf(element), 0);
  const gap = (span - filled) / (sorted.length - 1);

  const moves: Placement[] = [];
  let cursor = startOf(first);

  for (const element of sorted) {
    const move = isHorizontal
      ? placementIfMoved(element, cursor, element.y)
      : placementIfMoved(element, element.x, cursor);
    if (move !== null) moves.push(move);
    cursor += sizeOf(element) + gap;
  }

  return moves;
};
