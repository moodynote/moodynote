import type { ElementType } from '@moodynote/shared-types';
import type { Point, Rect, Size } from './geometry';

/** Its x, y, width and height are those of the card before it is rotated about its centre. */
export type RotatedRect = Rect & { rotation?: number };

const FULL_TURN = Math.PI * 2;
const DEGREE = Math.PI / 180;

export const canRotate = (type: ElementType): boolean => type !== 'arrow' && type !== 'frame';

export const centreOf = (box: Rect): Point => ({
  x: box.x + box.width / 2,
  y: box.y + box.height / 2,
});

export const rotated = (point: Point, centre: Point, angle: number): Point => {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const dx = point.x - centre.x;
  const dy = point.y - centre.y;
  return { x: centre.x + dx * cos - dy * sin, y: centre.y + dx * sin + dy * cos };
};

/** The straight box around a card as it is drawn. */
export const footprint = (box: RotatedRect): Rect => {
  if (box.rotation === undefined || box.rotation === 0) return box;

  const cos = Math.abs(Math.cos(box.rotation));
  const sin = Math.abs(Math.sin(box.rotation));
  const width = box.width * cos + box.height * sin;
  const height = box.width * sin + box.height * cos;
  const centre = centreOf(box);
  return { x: centre.x - width / 2, y: centre.y - height / 2, width, height };
};

/** Where a point of the board falls on the card before it is rotated. */
export const unrotated = (box: RotatedRect, point: Point): Point =>
  box.rotation === undefined || box.rotation === 0
    ? point
    : rotated(point, centreOf(box), -box.rotation);

/** How far the edge is from the centre, going straight along the normal. */
export const edgeDistance = (box: RotatedRect, normal: Point): number => {
  const along = rotated(normal, { x: 0, y: 0 }, -(box.rotation ?? 0));
  return Math.min(
    along.x === 0 ? Number.POSITIVE_INFINITY : box.width / 2 / Math.abs(along.x),
    along.y === 0 ? Number.POSITIVE_INFINITY : box.height / 2 / Math.abs(along.y),
  );
};

/** The place that keeps a rotated card's top left corner still while its size changes. */
export const resizedInPlace = (box: RotatedRect, size: Size): Point => {
  const angle = box.rotation ?? 0;
  const corner = rotated(box, centreOf(box), angle);
  const toCentre = rotated({ x: size.width / 2, y: size.height / 2 }, { x: 0, y: 0 }, angle);
  return {
    x: corner.x + toCentre.x - size.width / 2,
    y: corner.y + toCentre.y - size.height / 2,
  };
};

export const degreesOf = (rotation: number): number => Math.round(rotation / DEGREE);

export const svgRotation = (box: RotatedRect): string => {
  const centre = centreOf(box);
  return `rotate(${(box.rotation ?? 0) / DEGREE} ${centre.x} ${centre.y})`;
};

const withinHalfTurn = (rotation: number): number => {
  const turn = rotation - FULL_TURN * Math.round(rotation / FULL_TURN);
  return turn === -Math.PI ? Math.PI : turn + 0;
};

const RIGHT_ANGLE = 90 * DEGREE;
const RIGHT_ANGLE_PULL = 3 * DEGREE;
const STEP = 15 * DEGREE;

/** Close to a right angle it settles on it; in steps, on the nearest 15 degrees. */
export const settledRotation = (rotation: number, inSteps: boolean): number => {
  if (inSteps) return withinHalfTurn(Math.round(rotation / STEP) * STEP);

  const rightAngle = Math.round(rotation / RIGHT_ANGLE) * RIGHT_ANGLE;
  return withinHalfTurn(Math.abs(rotation - rightAngle) < RIGHT_ANGLE_PULL ? rightAngle : rotation);
};

export const steppedRotation = (rotation: number, degrees: number): number =>
  withinHalfTurn((degreesOf(rotation) + degrees) * DEGREE);

const RESIZE_CURSORS = ['nwse-resize', 'ns-resize', 'nesw-resize', 'ew-resize'] as const;

export const resizeCursor = (rotation: number): string => {
  const eighths = Math.round(rotation / (45 * DEGREE));
  return RESIZE_CURSORS[((eighths % 4) + 4) % 4] ?? 'nwse-resize';
};
