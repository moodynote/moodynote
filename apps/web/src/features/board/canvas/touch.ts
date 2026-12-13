import type { Point } from './geometry';

export const TOUCH_SLOP_PX = 8;

export const LONG_PRESS_MS = 500;

export type TouchRole = 'chrome' | 'pass' | 'board';

export const touchRole = ({
  onBoard,
  onHandle = false,
  toolInHand,
  elementSelected,
}: {
  onBoard: boolean;
  onHandle?: boolean;
  toolInHand: boolean;
  // Null when the finger is not on a card.
  elementSelected: boolean | null;
}): TouchRole => {
  if (!onBoard) return 'chrome';
  if (onHandle || toolInHand || elementSelected === true) return 'pass';
  return 'board';
};

const midpoint = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

export const beyondSlop = (from: Point, to: Point): boolean => distance(from, to) > TOUCH_SLOP_PX;

export const pinchStep = (
  before: readonly [Point, Point],
  after: readonly [Point, Point],
): { from: Point; to: Point; ratio: number } => {
  const distanceBefore = distance(before[0], before[1]);
  return {
    from: midpoint(before[0], before[1]),
    to: midpoint(after[0], after[1]),
    ratio: distanceBefore === 0 ? 1 : distance(after[0], after[1]) / distanceBefore,
  };
};
