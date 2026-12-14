import { asDataMap, createElement, ELEMENT_FIELD, updateElement } from '@moodynote/board-doc';
import type { ElementId } from '@moodynote/shared-types';
import { DEFAULT_INK_COLOR } from '@moodynote/ui';
import type * as Y from 'yjs';
import { readShape } from './drawing';
import { setElementData, type CanvasElement } from './elements';
import {
  ANCHOR_SIDES,
  overlaps,
  SIDE_NORMAL,
  type AnchorSide,
  type Ends,
  type Point,
  type Rect,
} from './geometry';
import { centreOf, edgeDistance, footprint, unrotated, type RotatedRect } from './rotation';

export const CURVATURES = ['straight', 'curved', 'elbow'] as const;
export type Curvature = (typeof CURVATURES)[number];

export const LINE_STYLES = ['solid', 'dashed', 'dotted'] as const;
export type LineStyle = (typeof LINE_STYLES)[number];

export const ARROWHEADS = ['none', 'arrow', 'circle', 'diamond'] as const;
export type Arrowhead = (typeof ARROWHEADS)[number];

// 'auto' takes the side facing the far end on every render; an end holding nothing is always 'auto'.
const ANCHORS = ['auto', ...ANCHOR_SIDES] as const;
type Anchor = (typeof ANCHORS)[number];

export type ArrowStyle = {
  curvature: Curvature;
  lineStyle: LineStyle;
  arrowheadStart: Arrowhead;
  arrowheadEnd: Arrowhead;
  color: string;
};

// point is in board coordinates and is read only while elementId is null.
export type ArrowEnd = {
  elementId: ElementId | null;
  anchor: Anchor;
  point: Point | null;
};

export type Arrow = ArrowStyle & { source: ArrowEnd; target: ArrowEnd; label: string | null };

export const ARROW_WIDTH = 2;

const HEAD_LENGTH = 13;
const HEAD_WIDTH = 10;

const HEAD_REACH: Record<Arrowhead, number> = {
  none: 0,
  arrow: HEAD_LENGTH,
  diamond: HEAD_LENGTH,
  circle: HEAD_WIDTH,
};

export const ANCHOR_GAP = 6;

const BOW = 0.16;

const CURVE_REACH = 0.4;
const CURVE_REACH_MIN = 26;
const CURVE_REACH_MAX = 170;

const LOOP_REACH = 0.85;
const LOOP_REACH_MIN = 64;
const ROTATED_LOOP_REACH = 3.2;

const LOOP_CLEARANCE = 46;

export const DEFAULT_ARROW_STYLE: ArrowStyle = {
  curvature: 'straight',
  lineStyle: 'solid',
  arrowheadStart: 'none',
  arrowheadEnd: 'arrow',
  color: DEFAULT_INK_COLOR,
};

const oneOf = <T extends string>(options: readonly T[], value: unknown, fallback: T): T =>
  (options as readonly unknown[]).includes(value) ? (value as T) : fallback;

const asElementId = (value: unknown): ElementId | null =>
  typeof value === 'string' && value !== '' ? (value as ElementId) : null;

const asPoint = (value: unknown): Point | null => {
  if (typeof value !== 'object' || value === null) return null;
  const { x, y } = value as { x?: unknown; y?: unknown };

  return typeof x === 'number' && typeof y === 'number' && Number.isFinite(x) && Number.isFinite(y)
    ? { x, y }
    : null;
};

export const readArrow = (element: CanvasElement): Arrow | null => {
  if (element.type !== 'arrow') return null;

  const data = asDataMap(element.node.get(ELEMENT_FIELD.data));
  if (data === null) return null;

  const color = data.get('color');
  const label = data.get('label');

  return {
    label: typeof label === 'string' && label !== '' ? label : null,
    source: {
      elementId: asElementId(data.get('sourceElementId')),
      anchor: oneOf(ANCHORS, data.get('sourceAnchor'), 'auto'),
      point: asPoint(data.get('sourcePoint')),
    },
    target: {
      elementId: asElementId(data.get('targetElementId')),
      anchor: oneOf(ANCHORS, data.get('targetAnchor'), 'auto'),
      point: asPoint(data.get('targetPoint')),
    },
    curvature: oneOf(CURVATURES, data.get('curvature'), 'straight'),
    lineStyle: oneOf(LINE_STYLES, data.get('lineStyle'), 'solid'),
    arrowheadStart: oneOf(ARROWHEADS, data.get('arrowheadStart'), 'none'),
    arrowheadEnd: oneOf(ARROWHEADS, data.get('arrowheadEnd'), 'arrow'),
    color: typeof color === 'string' ? color : DEFAULT_INK_COLOR,
  };
};

export const arrowStyle = (arrow: Arrow): ArrowStyle => ({
  curvature: arrow.curvature,
  lineStyle: arrow.lineStyle,
  arrowheadStart: arrow.arrowheadStart,
  arrowheadEnd: arrow.arrowheadEnd,
  color: arrow.color,
});

export const isPinned = (arrow: Arrow): boolean =>
  arrow.source.elementId !== null && arrow.target.elementId !== null;

/** The side is the one that faces that way as the card is drawn, rotated or not. */
export const anchorPoint = (box: RotatedRect, side: AnchorSide): Point => {
  const centre = centreOf(box);
  const normal = SIDE_NORMAL[side];
  const distance = edgeDistance(box, normal) + ANCHOR_GAP;

  return { x: centre.x + normal.x * distance, y: centre.y + normal.y * distance };
};

export const anchorHandles = (box: RotatedRect): { side: AnchorSide; at: Point }[] =>
  ANCHOR_SIDES.map((side) => ({ side, at: anchorPoint(box, side) }));

export const nearestSide = (box: RotatedRect, point: Point): AnchorSide => {
  let closest: AnchorSide = 'top';
  let closestDistance = Number.POSITIVE_INFINITY;

  for (const { side, at } of anchorHandles(box)) {
    const distance = Math.hypot(point.x - at.x, point.y - at.y);
    if (distance < closestDistance) {
      closestDistance = distance;
      closest = side;
    }
  }

  return closest;
};

// Hysteresis, so a card dragged along the diagonal does not flip the line's side on every frame.
const SIDE_HOLD = 1.35;

const facingSide = (
  card: RotatedRect,
  towards: Point,
  previousSide: AnchorSide | null = null,
): AnchorSide => {
  const box = footprint(card);
  const centre = centreOf(box);
  const dx = towards.x - centre.x;
  const dy = towards.y - centre.y;

  const acrossScore = Math.abs(dx) * box.height;
  const downScore = Math.abs(dy) * box.width;
  const wasAcross = previousSide === 'left' || previousSide === 'right';
  const wasDown = previousSide === 'top' || previousSide === 'bottom';
  const leavesAcross = wasAcross
    ? downScore <= acrossScore * SIDE_HOLD
    : wasDown
      ? acrossScore > downScore * SIDE_HOLD
      : acrossScore >= downScore;

  if (leavesAcross) return dx >= 0 ? 'right' : 'left';
  return dy >= 0 ? 'bottom' : 'top';
};

export type SideMemory = { from: AnchorSide | null; to: AnchorSide | null };

const isLoop = (arrow: Arrow): boolean =>
  arrow.source.elementId !== null && arrow.source.elementId === arrow.target.elementId;

const loopSide = (otherSide: AnchorSide | null): AnchorSide =>
  otherSide === 'top' ? 'right' : 'top';

export const arrowEnds = (
  arrow: Arrow,
  boxes: ReadonlyMap<ElementId, RotatedRect>,
  previousSides: SideMemory = { from: null, to: null },
): Ends | null => {
  const boxFor = (end: ArrowEnd): RotatedRect | null | undefined =>
    end.elementId === null ? null : boxes.get(end.elementId);

  const sourceBox = boxFor(arrow.source);
  const targetBox = boxFor(arrow.target);
  if (sourceBox === undefined || targetBox === undefined) return null;

  const chosenSide = (end: ArrowEnd, box: RotatedRect | null): AnchorSide | null =>
    box === null || end.anchor === 'auto' ? null : end.anchor;

  const sourceSide = chosenSide(arrow.source, sourceBox);
  const targetSide = chosenSide(arrow.target, targetBox);

  const towards = (
    end: ArrowEnd,
    box: RotatedRect | null,
    side: AnchorSide | null,
  ): Point | null =>
    box === null ? end.point : side === null ? centreOf(box) : anchorPoint(box, side);

  const towardsTarget = towards(arrow.target, targetBox, targetSide);
  const towardsSource = towards(arrow.source, sourceBox, sourceSide);
  if (towardsTarget === null || towardsSource === null) return null;

  // Overlapping cards share a side: facing each other, the two ends would cross and run backwards.
  const overlapSide =
    sourceBox !== null &&
    targetBox !== null &&
    sourceBox !== targetBox &&
    overlaps(footprint(sourceBox), footprint(targetBox))
      ? facingSide(sourceBox, towardsTarget)
      : null;

  const isSelfLoop = isLoop(arrow);
  const dynamicSide = (
    box: RotatedRect | null,
    farPoint: Point,
    otherSide: AnchorSide | null,
    previousSide: AnchorSide | null,
  ): AnchorSide | null =>
    box === null
      ? null
      : isSelfLoop
        ? loopSide(otherSide)
        : (overlapSide ?? facingSide(box, farPoint, previousSide));

  const fromSide =
    sourceSide ?? dynamicSide(sourceBox, towardsTarget, targetSide, previousSides.from);
  const toSide = targetSide ?? dynamicSide(targetBox, towardsSource, fromSide, previousSides.to);

  const place = (end: ArrowEnd, box: RotatedRect | null, side: AnchorSide | null): Point | null =>
    box === null || side === null ? end.point : anchorPoint(box, side);

  const from = place(arrow.source, sourceBox, fromSide);
  const to = place(arrow.target, targetBox, toSide);

  return from === null || to === null
    ? null
    : {
        from,
        to,
        fromSide,
        toSide,
        loopAround: isSelfLoop && sourceBox !== null ? footprint(sourceBox) : null,
      };
};

export type ArrowShape = {
  // SVG paths: d stops short of the heads, hit runs to their tips and is the press target.
  d: string;
  hit: string;
  start: { at: Point; angle: number };
  end: { at: Point; angle: number };
  box: Rect;
};

const angleFrom = (from: Point, to: Point): number => Math.atan2(to.y - from.y, to.x - from.x);

const cubicAt = (a: number, c1: number, c2: number, b: number, t: number): number => {
  const rest = 1 - t;
  return rest * rest * rest * a + 3 * rest * rest * t * c1 + 3 * rest * t * t * c2 + t * t * t * b;
};

const cubicExtent = (a: number, c1: number, c2: number, b: number): [number, number] => {
  let low = Math.min(a, b);
  let high = Math.max(a, b);

  const turn = -a + 3 * c1 - 3 * c2 + b;
  const slope = 2 * (a - 2 * c1 + c2);
  const start = c1 - a;
  const discriminant = slope * slope - 4 * turn * start;

  const roots =
    turn === 0
      ? slope === 0
        ? []
        : [-start / slope]
      : discriminant < 0
        ? []
        : [
            (-slope + Math.sqrt(discriminant)) / (2 * turn),
            (-slope - Math.sqrt(discriminant)) / (2 * turn),
          ];

  for (const t of roots) {
    if (t <= 0 || t >= 1) continue;
    const value = cubicAt(a, c1, c2, b, t);
    low = Math.min(low, value);
    high = Math.max(high, value);
  }

  return [low, high];
};

const boxAround = (
  xs: readonly [number, number],
  ys: readonly [number, number],
  pad: number,
): Rect => ({
  x: xs[0] - pad,
  y: ys[0] - pad,
  width: xs[1] - xs[0] + pad * 2,
  height: ys[1] - ys[0] + pad * 2,
});

const isHorizontalSide = (side: AnchorSide | null | undefined): boolean =>
  side === 'left' || side === 'right';

const elbowCorners = (ends: Ends): [Point, Point] => {
  const { from, to, fromSide, toSide } = ends;
  const flat = Math.abs(to.x - from.x) >= Math.abs(to.y - from.y);
  const leavesFlat = fromSide == null ? flat : isHorizontalSide(fromSide);
  const arrivesFlat =
    toSide == null
      ? fromSide == null
        ? flat
        : isHorizontalSide(fromSide)
      : isHorizontalSide(toSide);

  if (leavesFlat && arrivesFlat) {
    const middle = (from.x + to.x) / 2;
    return [
      { x: middle, y: from.y },
      { x: middle, y: to.y },
    ];
  }

  if (!leavesFlat && !arrivesFlat) {
    const middle = (from.y + to.y) / 2;
    return [
      { x: from.x, y: middle },
      { x: to.x, y: middle },
    ];
  }

  const corner = leavesFlat ? { x: to.x, y: from.y } : { x: from.x, y: to.y };
  return [corner, corner];
};

const round = (value: number): number => Math.round(value * 100) / 100;
const formatPoint = (point: Point): string => `${round(point.x)},${round(point.y)}`;

const offsetAlong = (point: Point, normal: Point | null, reach: number): Point => ({
  x: point.x + (normal?.x ?? 0) * reach,
  y: point.y + (normal?.y ?? 0) * reach,
});

/** How much of the box is still ahead of a point leaving it: none, unless the card is rotated. */
const distanceOut = (box: Rect | null | undefined, point: Point, normal: Point | null): number => {
  if (box == null || normal === null) return 0;
  const centre = centreOf(box);
  const half = (Math.abs(normal.x) * box.width + Math.abs(normal.y) * box.height) / 2;
  const reached = (point.x - centre.x) * normal.x + (point.y - centre.y) * normal.y;
  return Math.max(0, half - reached);
};

const loopControls = (ends: Ends): [Point, Point] => {
  const { from, to, fromSide, toSide, loopAround } = ends;
  const span = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const leaves = fromSide == null ? null : SIDE_NORMAL[fromSide];
  const arrives = toSide == null ? null : SIDE_NORMAL[toSide];
  const areSidesOpposite =
    leaves !== null && arrives !== null && leaves.x + arrives.x === 0 && leaves.y + arrives.y === 0;
  const out = ROTATED_LOOP_REACH * distanceOut(loopAround, from, leaves);
  const back = ROTATED_LOOP_REACH * distanceOut(loopAround, to, arrives);

  if (!areSidesOpposite) {
    const reach = Math.max(LOOP_REACH_MIN, span * LOOP_REACH);
    return [offsetAlong(from, leaves, reach + out), offsetAlong(to, arrives, reach + back)];
  }

  const across = { x: -(to.y - from.y) / span, y: (to.x - from.x) / span };
  const half =
    loopAround == null
      ? span / 2
      : (Math.abs(across.x) * loopAround.width + Math.abs(across.y) * loopAround.height) / 2;
  // A cubic gets only three quarters of the way to its controls, hence four thirds.
  const swing = ((half + LOOP_CLEARANCE) * 4) / 3;

  return [
    offsetAlong(offsetAlong(from, leaves, LOOP_REACH_MIN + out), across, swing),
    offsetAlong(offsetAlong(to, arrives, LOOP_REACH_MIN + back), across, swing),
  ];
};

const controlsOf = (arrow: Arrow, ends: Ends): [Point, Point] | null => {
  if (isLoop(arrow)) return loopControls(ends);
  if (arrow.curvature !== 'curved') return null;

  const { from, to, fromSide, toSide } = ends;
  const span = Math.hypot(to.x - from.x, to.y - from.y);
  const reach = Math.min(Math.max(span * CURVE_REACH, CURVE_REACH_MIN), CURVE_REACH_MAX);
  const bow = { x: -(to.y - from.y) * BOW, y: (to.x - from.x) * BOW };

  const push = (point: Point, side: AnchorSide | null | undefined): Point =>
    side == null
      ? { x: point.x + bow.x, y: point.y + bow.y }
      : offsetAlong(point, SIDE_NORMAL[side], reach);

  return [push(from, fromSide), push(to, toSide)];
};

export const arrowShape = (arrow: Arrow, ends: Ends): ArrowShape => {
  const { from, to } = ends;
  const hasHeads = arrow.arrowheadStart !== 'none' || arrow.arrowheadEnd !== 'none';
  const pad = ARROW_WIDTH + (hasHeads ? HEAD_LENGTH : 0);

  const stopShort = (point: Point, angle: number, kind: Arrowhead, towards: Point): Point => {
    const reach = HEAD_REACH[kind];
    if (reach === 0) return point;

    const room = Math.hypot(towards.x - point.x, towards.y - point.y) * 0.45;
    const back = Math.min(reach - ARROW_WIDTH, room);
    return { x: point.x - Math.cos(angle) * back, y: point.y - Math.sin(angle) * back };
  };

  // Before the elbow: a loop is a curve whatever its curvature.
  const controls = controlsOf(arrow, ends);
  if (controls !== null) {
    const [first, second] = controls;
    const start = { at: from, angle: angleFrom(first, from) };
    const end = { at: to, angle: angleFrom(second, to) };
    const body = (a: Point, b: Point): string =>
      `M${formatPoint(a)} C${formatPoint(first)} ${formatPoint(second)} ${formatPoint(b)}`;

    return {
      d: body(
        stopShort(from, start.angle, arrow.arrowheadStart, first),
        stopShort(to, end.angle, arrow.arrowheadEnd, second),
      ),
      hit: body(from, to),
      start,
      end,
      box: boxAround(
        cubicExtent(from.x, first.x, second.x, to.x),
        cubicExtent(from.y, first.y, second.y, to.y),
        pad,
      ),
    };
  }

  if (arrow.curvature === 'elbow') {
    const [first, second] = elbowCorners(ends);
    const xs = [from.x, first.x, second.x, to.x];
    const ys = [from.y, first.y, second.y, to.y];
    const start = { at: from, angle: angleFrom(first, from) };
    const end = { at: to, angle: angleFrom(second, to) };
    const body = (a: Point, b: Point): string =>
      `M${formatPoint(a)} L${formatPoint(first)} L${formatPoint(second)} L${formatPoint(b)}`;

    return {
      d: body(
        stopShort(from, start.angle, arrow.arrowheadStart, first),
        stopShort(to, end.angle, arrow.arrowheadEnd, second),
      ),
      hit: body(from, to),
      start,
      end,
      box: boxAround([Math.min(...xs), Math.max(...xs)], [Math.min(...ys), Math.max(...ys)], pad),
    };
  }

  const start = { at: from, angle: angleFrom(to, from) };
  const end = { at: to, angle: angleFrom(from, to) };
  const body = (a: Point, b: Point): string => `M${formatPoint(a)} L${formatPoint(b)}`;

  return {
    d: body(
      stopShort(from, start.angle, arrow.arrowheadStart, to),
      stopShort(to, end.angle, arrow.arrowheadEnd, from),
    ),
    hit: body(from, to),
    start,
    end,
    box: boxAround(
      [Math.min(from.x, to.x), Math.max(from.x, to.x)],
      [Math.min(from.y, to.y), Math.max(from.y, to.y)],
      pad,
    ),
  };
};

export const headPath = (kind: Arrowhead, tip: Point, angle: number): string => {
  if (kind === 'none') return '';

  const forward = { x: Math.cos(angle), y: Math.sin(angle) };
  const across = { x: -forward.y, y: forward.x };
  const step = (along: number, sideways: number): Point => ({
    x: tip.x - forward.x * along + across.x * sideways,
    y: tip.y - forward.y * along + across.y * sideways,
  });

  if (kind === 'circle') {
    const radius = HEAD_WIDTH / 2;
    const left = step(radius * 2, 0);
    const right = tip;
    // An SVG arc cannot draw a full circle, so it takes two half turns.
    return `M${formatPoint(left)} A${radius},${radius} 0 1 0 ${formatPoint(right)} A${radius},${radius} 0 1 0 ${formatPoint(left)}Z`;
  }

  if (kind === 'diamond') {
    return `M${formatPoint(tip)} L${formatPoint(step(HEAD_LENGTH / 2, HEAD_WIDTH / 2))} L${formatPoint(step(HEAD_LENGTH, 0))} L${formatPoint(step(HEAD_LENGTH / 2, -HEAD_WIDTH / 2))}Z`;
  }

  return `M${formatPoint(tip)} L${formatPoint(step(HEAD_LENGTH, HEAD_WIDTH / 2))} L${formatPoint(step(HEAD_LENGTH, -HEAD_WIDTH / 2))}Z`;
};

export const DASH_ARRAY: Record<LineStyle, string | undefined> = {
  solid: undefined,
  dashed: '10 7',
  dotted: '0.5 5',
};

const PREVIOUS_SIDES = new Map<ElementId, SideMemory>();

export const placeArrows = (elements: readonly CanvasElement[]): CanvasElement[] => {
  if (!elements.some((element) => element.type === 'arrow')) return [...elements];

  const boxes = new Map<ElementId, RotatedRect>(elements.map((element) => [element.id, element]));

  for (const id of PREVIOUS_SIDES.keys()) {
    if (!boxes.has(id)) PREVIOUS_SIDES.delete(id);
  }

  return elements.map((element) => {
    const arrow = readArrow(element);
    if (arrow === null) return element;

    const ends = arrowEnds(arrow, boxes, PREVIOUS_SIDES.get(element.id));
    // An unresolved arrow keeps its stored box, so it can still be selected and deleted.
    if (ends === null) return { ...element, ends: null };
    PREVIOUS_SIDES.set(element.id, { from: ends.fromSide ?? null, to: ends.toSide ?? null });

    return { ...element, ...arrowShape(arrow, ends).box, ends };
  });
};

// Never an arrow: an arrow's box comes from what it holds, so it cannot be held itself.
export const canHoldArrow = (element: CanvasElement): boolean =>
  element.type !== 'arrow' && (element.type !== 'drawing' || readShape(element) !== null);

const isOnCard = (element: CanvasElement, at: Point, reach = 0): boolean => {
  const point = unrotated(element, at);
  return (
    point.x >= element.x - reach &&
    point.x <= element.x + element.width + reach &&
    point.y >= element.y - reach &&
    point.y <= element.y + element.height + reach
  );
};

export const elementNear = (
  elements: readonly CanvasElement[],
  point: Point,
  reach: number,
  hoveredId: ElementId | null = null,
): CanvasElement | null => {
  const covers = (element: CanvasElement): boolean => isOnCard(element, point, reach);

  const hovered =
    hoveredId === null ? undefined : elements.find((element) => element.id === hoveredId);
  if (hovered !== undefined && canHoldArrow(hovered) && covers(hovered)) return hovered;

  for (let index = elements.length - 1; index >= 0; index -= 1) {
    const element = elements[index];
    if (element !== undefined && canHoldArrow(element) && covers(element)) return element;
  }

  return null;
};

export const elementUnder = (
  elements: readonly CanvasElement[],
  point: Point,
): CanvasElement | null => {
  for (let index = elements.length - 1; index >= 0; index -= 1) {
    const element = elements[index];
    if (element !== undefined && canHoldArrow(element) && isOnCard(element, point)) return element;
  }

  return null;
};

export const endUnder = (
  elements: readonly CanvasElement[],
  point: Point,
  reach: number,
): ArrowEnd => {
  const nearestHandle = (cards: readonly CanvasElement[]): ArrowEnd | null => {
    let closest: { end: ArrowEnd; distance: number } | null = null;

    for (const element of cards) {
      if (!canHoldArrow(element)) continue;

      for (const { side, at } of anchorHandles(element)) {
        const distance = Math.hypot(point.x - at.x, point.y - at.y);
        if (distance > reach || (closest !== null && distance >= closest.distance)) continue;
        closest = { end: { elementId: element.id, anchor: side, point: null }, distance };
      }
    }

    return closest?.end ?? null;
  };

  const under = elementUnder(elements, point);
  if (under !== null) {
    return nearestHandle([under]) ?? { elementId: under.id, anchor: 'auto', point: null };
  }

  return nearestHandle(elements) ?? { elementId: null, anchor: 'auto', point };
};

const asEnd = (end: ArrowEnd) => ({
  elementId: end.elementId,
  anchor: end.anchor,
  point: end.elementId === null ? end.point : null,
});

const sameEnd = (a: ArrowEnd, b: ArrowEnd): boolean =>
  a.elementId === b.elementId &&
  a.anchor === b.anchor &&
  (a.point === null || b.point === null
    ? a.point === b.point
    : a.point.x === b.point.x && a.point.y === b.point.y);

const isDegenerate = (source: ArrowEnd, target: ArrowEnd): boolean =>
  source.elementId !== null &&
  source.elementId === target.elementId &&
  source.anchor === target.anchor;

export const addArrow = (
  doc: Y.Doc,
  elements: readonly CanvasElement[],
  draft: ArrowStyle & { source: ArrowEnd; target: ArrowEnd },
): ElementId | null => {
  const source = asEnd(draft.source);
  const target = asEnd(draft.target);
  if (isDegenerate(source, target)) return null;

  const arrow: Arrow = { ...draft, source, target, label: null };
  const boxes = new Map<ElementId, RotatedRect>(elements.map((element) => [element.id, element]));

  const ends = arrowEnds(arrow, boxes);
  if (ends === null) return null;
  const { box } = arrowShape(arrow, ends);

  return createElement(doc, {
    type: 'arrow',
    x: Math.round(box.x),
    y: Math.round(box.y),
    width: Math.max(1, Math.round(box.width)),
    height: Math.max(1, Math.round(box.height)),
    data: {
      sourceElementId: source.elementId,
      targetElementId: target.elementId,
      sourceAnchor: source.anchor,
      targetAnchor: target.anchor,
      sourcePoint: source.point,
      targetPoint: target.point,
      curvature: draft.curvature,
      lineStyle: draft.lineStyle,
      arrowheadStart: draft.arrowheadStart,
      arrowheadEnd: draft.arrowheadEnd,
      color: draft.color,
      label: null,
    },
  });
};

export const restyleArrow = (doc: Y.Doc, id: ElementId, patch: Partial<ArrowStyle>): void => {
  setElementData(doc, id, patch);
};

export const relabelArrow = (doc: Y.Doc, id: ElementId, label: string): void => {
  const trimmed = label.trim();
  setElementData(doc, id, { label: trimmed === '' ? null : trimmed.slice(0, 200) });
};

export const arrowMidpoint = (arrow: Arrow, ends: Ends): Point => {
  const run = arrowPolyline(arrow, ends);
  let total = 0;
  for (let index = 1; index < run.length; index += 1) {
    total += Math.hypot(run[index]!.x - run[index - 1]!.x, run[index]!.y - run[index - 1]!.y);
  }

  let walked = 0;
  for (let index = 1; index < run.length; index += 1) {
    const from = run[index - 1]!;
    const to = run[index]!;
    const piece = Math.hypot(to.x - from.x, to.y - from.y);
    if (walked + piece >= total / 2) {
      const along = piece === 0 ? 0 : (total / 2 - walked) / piece;
      return { x: from.x + (to.x - from.x) * along, y: from.y + (to.y - from.y) * along };
    }
    walked += piece;
  }

  return ends.from;
};

export const ARROW_END_KEYS = ['source', 'target'] as const;
export type ArrowEndKey = (typeof ARROW_END_KEYS)[number];

export const reaimArrow = (
  doc: Y.Doc,
  element: CanvasElement,
  which: ArrowEndKey,
  end: ArrowEnd,
): boolean => {
  const arrow = readArrow(element);
  if (arrow === null) return false;

  const source = which === 'source' ? asEnd(end) : asEnd(arrow.source);
  const target = which === 'target' ? asEnd(end) : asEnd(arrow.target);
  if (isDegenerate(source, target)) return false;

  const moved = which === 'source' ? source : target;
  // Yjs records a value set to itself as a change, which would add a second undo entry per gesture.
  if (sameEnd(moved, asEnd(arrow[which]))) return true;
  setElementData(doc, element.id, {
    [`${which}ElementId`]: moved.elementId,
    [`${which}Anchor`]: moved.anchor,
    [`${which}Point`]: moved.point,
  });
  return true;
};

export const moveArrowBy = (doc: Y.Doc, element: CanvasElement, dx: number, dy: number): void => {
  const arrow = readArrow(element);
  if (arrow === null || isPinned(arrow)) return;

  const shifted = (end: ArrowEnd): Point | null =>
    end.elementId !== null || end.point === null
      ? null
      : { x: Math.round(end.point.x + dx), y: Math.round(end.point.y + dy) };

  const patch: Record<string, unknown> = {};
  const source = shifted(arrow.source);
  const target = shifted(arrow.target);
  if (source !== null) patch.sourcePoint = source;
  if (target !== null) patch.targetPoint = target;

  setElementData(doc, element.id, patch);
};

export const arrowsHolding = (
  elements: readonly CanvasElement[],
  ids: readonly ElementId[],
): ElementId[] =>
  elements
    .filter((element) => {
      const arrow = readArrow(element);
      return (
        arrow !== null &&
        ((arrow.source.elementId !== null && ids.includes(arrow.source.elementId)) ||
          (arrow.target.elementId !== null && ids.includes(arrow.target.elementId)))
      );
    })
    .map((element) => element.id);

const CURVE_STEPS = 16;

export const arrowPolyline = (arrow: Arrow, ends: Ends): Point[] => {
  const controls = controlsOf(arrow, ends);
  if (controls === null) {
    return arrow.curvature === 'elbow'
      ? [ends.from, ...elbowCorners(ends), ends.to]
      : [ends.from, ends.to];
  }

  const [first, second] = controls;
  const run: Point[] = [];
  for (let step = 0; step <= CURVE_STEPS; step += 1) {
    const t = step / CURVE_STEPS;
    run.push({
      x: cubicAt(ends.from.x, first.x, second.x, ends.to.x, t),
      y: cubicAt(ends.from.y, first.y, second.y, ends.to.y, t),
    });
  }

  return run;
};

const distanceToSegment = (point: Point, a: Point, b: Point): number => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  const t =
    lengthSquared === 0
      ? 0
      : Math.min(1, Math.max(0, ((point.x - a.x) * dx + (point.y - a.y) * dy) / lengthSquared));

  return Math.hypot(point.x - (a.x + dx * t), point.y - (a.y + dy * t));
};

export const isArrowUnder = (element: CanvasElement, point: Point, reach: number): boolean => {
  if (element.type !== 'arrow' || element.ends == null) return false;

  if (
    point.x < element.x - reach ||
    point.y < element.y - reach ||
    point.x > element.x + element.width + reach ||
    point.y > element.y + element.height + reach
  ) {
    return false;
  }

  const arrow = readArrow(element);
  if (arrow === null) return false;

  const run = arrowPolyline(arrow, element.ends);
  const limit = reach + ARROW_WIDTH / 2;

  for (let index = 1; index < run.length; index += 1) {
    const a = run[index - 1];
    const b = run[index];
    if (a === undefined || b === undefined) continue;
    if (distanceToSegment(point, a, b) <= limit) return true;
  }

  return false;
};

// The fraction of segment ab inside the rectangle, by Liang-Barsky clipping.
const insideShare = (a: Point, b: Point, rect: Rect): number => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let enter = 0;
  let leave = 1;

  const walls: [number, number][] = [
    [-dx, a.x - rect.x],
    [dx, rect.x + rect.width - a.x],
    [-dy, a.y - rect.y],
    [dy, rect.y + rect.height - a.y],
  ];

  for (const [towards, room] of walls) {
    if (towards === 0) {
      if (room < 0) return 0;
      continue;
    }
    const t = room / towards;
    if (towards < 0) {
      if (t > leave) return 0;
      if (t > enter) enter = t;
    } else {
      if (t < enter) return 0;
      if (t < leave) leave = t;
    }
  }

  return Math.max(0, leave - enter);
};

export const arrowWithin = (element: CanvasElement, rect: Rect, coverage: number): boolean => {
  if (element.type !== 'arrow' || element.ends == null) return false;

  const arrow = readArrow(element);
  if (arrow === null) return false;

  const run = arrowPolyline(arrow, element.ends);
  let length = 0;
  let insideLength = 0;

  for (let index = 1; index < run.length; index += 1) {
    const a = run[index - 1];
    const b = run[index];
    if (a === undefined || b === undefined) continue;
    const piece = Math.hypot(b.x - a.x, b.y - a.y);
    length += piece;
    insideLength += insideShare(a, b, rect) * piece;
  }

  return length > 0 && insideLength / length >= coverage;
};

export const driftedArrows = (
  elements: readonly CanvasElement[],
): { id: ElementId; box: Rect }[] => {
  const drifted: { id: ElementId; box: Rect }[] = [];

  for (const element of elements) {
    if (element.type !== 'arrow' || element.ends == null) continue;

    const storedX = element.node.get(ELEMENT_FIELD.x);
    const box = { x: element.x, y: element.y, width: element.width, height: element.height };
    const hasDrifted =
      typeof storedX !== 'number' ||
      Math.abs(storedX - box.x) >= 1 ||
      Math.abs(Number(element.node.get(ELEMENT_FIELD.y)) - box.y) >= 1 ||
      Math.abs(Number(element.node.get(ELEMENT_FIELD.width)) - box.width) >= 1 ||
      Math.abs(Number(element.node.get(ELEMENT_FIELD.height)) - box.height) >= 1;

    if (hasDrifted) {
      drifted.push({
        id: element.id,
        box: {
          x: Math.round(box.x),
          y: Math.round(box.y),
          width: Math.max(1, Math.round(box.width)),
          height: Math.max(1, Math.round(box.height)),
        },
      });
    }
  }

  return drifted;
};

// Outside the undo history: the stored box is a copy for the projection, not a user's edit.
export const settleArrowBoxes = (
  doc: Y.Doc,
  drifted: readonly { id: ElementId; box: Rect }[],
): void => {
  doc.transact(() => {
    for (const { id, box } of drifted) updateElement(doc, id, box, 'fit');
  }, 'fit');
};
