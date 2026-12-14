import { asDataMap, createElement, ELEMENT_FIELD } from '@moodynote/board-doc';
import type { ElementId } from '@moodynote/shared-types';
import { DEFAULT_INK_COLOR } from '@moodynote/ui';
import type * as Y from 'yjs';
import type { CanvasElement } from './elements';
import type { Point } from './geometry';
import { unrotated } from './rotation';
import {
  simplifyStroke,
  strokeBox,
  strokeReaches,
  translatePoints,
  type Stroke,
  type StrokeTool,
} from './stroke';

export type ShapeTool = 'rectangle' | 'ellipse' | 'line';

export type CanvasTool =
  'select' | StrokeTool | ShapeTool | 'eraser' | 'arrow' | 'laser' | 'sticker';

/** The stickers are dragged out of a panel, with nothing in hand on the board meanwhile. */
export const toolOnBoard = (tool: CanvasTool): Exclude<CanvasTool, 'sticker'> =>
  tool === 'sticker' ? 'select' : tool;

export const isStrokeTool = (tool: CanvasTool): tool is StrokeTool =>
  tool === 'pen' || tool === 'marker' || tool === 'highlighter';

export const isShapeTool = (tool: CanvasTool): tool is ShapeTool =>
  tool === 'rectangle' || tool === 'ellipse' || tool === 'line';

export const STROKE_SIZES: Record<StrokeTool, readonly [number, number, number]> = {
  pen: [2, 4, 9],
  marker: [6, 10, 16],
  highlighter: [14, 24, 38],
};

export const SHAPE_SIZES: readonly [number, number, number] = STROKE_SIZES.pen;

export const defaultSize = (tool: StrokeTool): number => STROKE_SIZES[tool][1];

// In screen pixels, not board units.
export const ERASER_REACH_PX = 10;

const SIMPLIFY_TOLERANCE_SCREEN_PX = 0.75;

// The samples arrive in board coordinates and are stored relative to the element's corner.
export const addDrawing = (doc: Y.Doc, stroke: Stroke, scale: number): ElementId | null => {
  const simplified = simplifyStroke(stroke.points, SIMPLIFY_TOLERANCE_SCREEN_PX / scale);
  const box = strokeBox({ ...stroke, points: simplified });
  if (box === null) return null;

  const left = Math.floor(box.x);
  const top = Math.floor(box.y);

  return createElement(doc, {
    type: 'drawing',
    x: left,
    y: top,
    width: Math.max(1, Math.ceil(box.x + box.width) - left),
    height: Math.max(1, Math.ceil(box.y + box.height) - top),
    data: {
      tool: stroke.tool,
      color: stroke.color,
      size: stroke.size,
      pressureFrom: stroke.pressureFrom,
      points: translatePoints(simplified, -left, -top),
    },
  });
};

const asNumbers = (value: unknown): number[] =>
  Array.isArray(value) && value.every((entry) => typeof entry === 'number') ? value : [];

export const readStroke = (element: CanvasElement): Stroke | null => {
  if (element.type !== 'drawing') return null;

  const data = asDataMap(element.node.get(ELEMENT_FIELD.data));
  const points = asNumbers(data?.get('points'));
  if (points.length === 0) return null;

  const tool = data?.get('tool');
  if (typeof tool === 'string' && isShapeTool(tool as CanvasTool)) return null;
  const color = data?.get('color');
  const size = data?.get('size');

  return {
    tool: tool === 'highlighter' || tool === 'marker' ? tool : 'pen',
    color: typeof color === 'string' ? color : DEFAULT_INK_COLOR,
    size: typeof size === 'number' && size > 0 ? size : 4,
    pressureFrom: data?.get('pressureFrom') === 'device' ? 'device' : 'velocity',
    points,
  };
};

/** Board units while being drawn, element units once stored. */
export type Shape = {
  tool: ShapeTool;
  color: string;
  size: number;
  from: Point;
  to: Point;
};

export const addShape = (doc: Y.Doc, shape: Shape): ElementId => {
  const halfWidth = shape.size / 2;
  const left = Math.floor(Math.min(shape.from.x, shape.to.x) - halfWidth);
  const top = Math.floor(Math.min(shape.from.y, shape.to.y) - halfWidth);
  const right = Math.ceil(Math.max(shape.from.x, shape.to.x) + halfWidth);
  const bottom = Math.ceil(Math.max(shape.from.y, shape.to.y) + halfWidth);

  return createElement(doc, {
    type: 'drawing',
    x: left,
    y: top,
    width: Math.max(1, right - left),
    height: Math.max(1, bottom - top),
    data: {
      tool: shape.tool,
      color: shape.color,
      size: shape.size,
      // Unused by a shape, required by the drawing schema.
      pressureFrom: 'velocity',
      points: translatePoints(
        [shape.from.x, shape.from.y, 0.5, shape.to.x, shape.to.y, 0.5],
        -left,
        -top,
      ),
    },
  });
};

export const readShape = (element: CanvasElement): Shape | null => {
  if (element.type !== 'drawing') return null;

  const data = asDataMap(element.node.get(ELEMENT_FIELD.data));
  const tool = data?.get('tool');
  if (typeof tool !== 'string' || !isShapeTool(tool as CanvasTool)) return null;

  const points = asNumbers(data?.get('points'));
  if (points.length < 6) return null;
  const color = data?.get('color');
  const size = data?.get('size');

  return {
    tool: tool as ShapeTool,
    color: typeof color === 'string' ? color : DEFAULT_INK_COLOR,
    size: typeof size === 'number' && size > 0 ? size : 4,
    from: { x: points[0] ?? 0, y: points[1] ?? 0 },
    to: { x: points[3] ?? 0, y: points[4] ?? 0 },
  };
};

const ELLIPSE_HIT_SEGMENTS = 32;

export const shapeOutlinePoints = (shape: Shape): number[] => {
  const { from, to } = shape;

  if (shape.tool === 'line') return [from.x, from.y, 0.5, to.x, to.y, 0.5];

  if (shape.tool === 'rectangle') {
    // prettier-ignore
    return [
      from.x, from.y, 0.5,
      to.x, from.y, 0.5,
      to.x, to.y, 0.5,
      from.x, to.y, 0.5,
      from.x, from.y, 0.5,
    ];
  }

  const centre = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 };
  const radiusX = Math.abs(to.x - from.x) / 2;
  const radiusY = Math.abs(to.y - from.y) / 2;
  const points: number[] = [];
  for (let step = 0; step <= ELLIPSE_HIT_SEGMENTS; step += 1) {
    const angle = (step / ELLIPSE_HIT_SEGMENTS) * Math.PI * 2;
    points.push(centre.x + Math.cos(angle) * radiusX, centre.y + Math.sin(angle) * radiusY, 0.5);
  }
  return points;
};

export const isShapeUnder = (element: CanvasElement, at: Point, reach: number): boolean => {
  if (element.type !== 'drawing') return false;
  const point = unrotated(element, at);

  if (
    point.x < element.x - reach ||
    point.y < element.y - reach ||
    point.x > element.x + element.width + reach ||
    point.y > element.y + element.height + reach
  ) {
    return false;
  }

  const shape = readShape(element);
  if (shape === null) return false;

  return strokeReaches(
    shapeOutlinePoints(shape),
    { x: point.x - element.x, y: point.y - element.y },
    reach + shape.size / 2,
  );
};

export const shapePath = (shape: Shape): string => {
  const { from, to } = shape;

  if (shape.tool === 'line') return `M${from.x},${from.y} L${to.x},${to.y}`;

  if (shape.tool === 'rectangle') {
    return `M${from.x},${from.y} H${to.x} V${to.y} H${from.x} Z`;
  }

  const radiusX = Math.abs(to.x - from.x) / 2;
  const radiusY = Math.abs(to.y - from.y) / 2;
  const centreY = (from.y + to.y) / 2;
  const left = Math.min(from.x, to.x);
  const right = Math.max(from.x, to.x);
  return (
    `M${left},${centreY} ` +
    `A${radiusX},${radiusY} 0 1 0 ${right},${centreY} ` +
    `A${radiusX},${radiusY} 0 1 0 ${left},${centreY} Z`
  );
};

export const isStrokeUnder = (element: CanvasElement, at: Point, reach: number): boolean => {
  if (element.type !== 'drawing') return false;
  const point = unrotated(element, at);

  if (
    point.x < element.x - reach ||
    point.y < element.y - reach ||
    point.x > element.x + element.width + reach ||
    point.y > element.y + element.height + reach
  ) {
    return false;
  }

  const stroke = readStroke(element);
  if (stroke === null) return false;

  return strokeReaches(
    stroke.points,
    { x: point.x - element.x, y: point.y - element.y },
    reach + stroke.size / 2,
  );
};
