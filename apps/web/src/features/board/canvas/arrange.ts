import type { ElementId } from '@moodynote/shared-types';
import type { CanvasElement } from './elements';
import type { Rect } from './geometry';
import { footprint } from './rotation';
import { boundsOf } from './selection';

export const ALIGNMENTS = ['left', 'centreX', 'right', 'top', 'middleY', 'bottom'] as const;
export type Alignment = (typeof ALIGNMENTS)[number];

export const DISTRIBUTIONS = ['horizontal', 'vertical'] as const;
export type Distribution = (typeof DISTRIBUTIONS)[number];

export type Placement = { id: ElementId; x: number; y: number };

/** From where the card's footprint goes to where the card itself does. */
const placementIfMoved = (element: CanvasElement, x: number, y: number): Placement | null => {
  const box = footprint(element);
  const at = {
    x: Math.round(element.x + x - box.x),
    y: Math.round(element.y + y - box.y),
  };
  return at.x === element.x && at.y === element.y ? null : { id: element.id, ...at };
};

const alignedWithin = (
  box: Rect,
  element: Rect,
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
    const at = alignedWithin(box, footprint(element), alignment);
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
  const sizeOf = (element: CanvasElement) =>
    isHorizontal ? footprint(element).width : footprint(element).height;
  const startOf = (element: CanvasElement) =>
    isHorizontal ? footprint(element).x : footprint(element).y;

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
      ? placementIfMoved(element, cursor, footprint(element).y)
      : placementIfMoved(element, footprint(element).x, cursor);
    if (move !== null) moves.push(move);
    cursor += sizeOf(element) + gap;
  }

  return moves;
};
