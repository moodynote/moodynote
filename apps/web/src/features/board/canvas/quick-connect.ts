import { createElement } from '@moodynote/board-doc';
import type { ElementId } from '@moodynote/shared-types';
import { DEFAULT_NOTE_COLOR } from '@moodynote/ui';
import type * as Y from 'yjs';
import { addArrow, canHoldArrow, type ArrowStyle } from './arrows';
import {
  elementColor,
  NOTE_HEIGHT,
  NOTE_WIDTH,
  noteVariant,
  readElements,
  type CanvasElement,
} from './elements';
import { fitFrame, placeChildren } from './frames';
import { overlaps, type Point, type Rect, type Size } from './geometry';
import { footprint } from './rotation';

export type Direction = 'right' | 'down' | 'left' | 'up';

export const DIRECTION_KEYS: Readonly<Record<string, Direction>> = {
  ArrowRight: 'right',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowUp: 'up',
};

export const LEAD_GAP = 96;

export const SIBLING_GAP = 32;

const MAX_PLACEMENT_TRIES = 24;

export const canLeadFrom = (element: CanvasElement): boolean => canHoldArrow(element);

const obstructs = (element: CanvasElement): boolean =>
  element.type !== 'frame' && canHoldArrow(element);

export const nextSpot = (
  elements: readonly CanvasElement[],
  source: Rect,
  size: Size,
  direction: Direction,
  snap: (point: Point) => Point = (point) => point,
): Point => {
  const isHorizontal = direction === 'right' || direction === 'left';
  const start: Point = {
    x: isHorizontal
      ? direction === 'right'
        ? source.x + source.width + LEAD_GAP
        : source.x - LEAD_GAP - size.width
      : source.x + (source.width - size.width) / 2,
    y: isHorizontal
      ? source.y + (source.height - size.height) / 2
      : direction === 'down'
        ? source.y + source.height + LEAD_GAP
        : source.y - LEAD_GAP - size.height,
  };
  const step = isHorizontal ? size.height + SIBLING_GAP : size.width + SIBLING_GAP;
  const obstacles = elements.filter(obstructs).map(footprint);

  for (let tried = 0; tried < MAX_PLACEMENT_TRIES; tried += 1) {
    const spot = snap({
      x: isHorizontal ? start.x : start.x + tried * step,
      y: isHorizontal ? start.y + tried * step : start.y,
    });
    const paddedSpot = {
      x: spot.x - SIBLING_GAP / 2,
      y: spot.y - SIBLING_GAP / 2,
      width: size.width + SIBLING_GAP,
      height: size.height + SIBLING_GAP,
    };
    if (!obstacles.some((obstacle) => overlaps(paddedSpot, obstacle))) return spot;
  }
  return snap(start);
};

export const leadNote = (
  doc: Y.Doc,
  elements: readonly CanvasElement[],
  source: CanvasElement,
  direction: Direction,
  style: ArrowStyle,
  snap?: (point: Point) => Point,
): { id: ElementId; box: Rect } => {
  const isFromNote = source.type === 'note';
  const size: Size = isFromNote
    ? { width: source.width, height: source.height }
    : { width: NOTE_WIDTH, height: NOTE_HEIGHT };
  const spot = nextSpot(elements, footprint(source), size, direction, snap);
  const frame =
    source.parentId === null
      ? null
      : (elements.find((element) => element.id === source.parentId && element.type === 'frame') ??
        null);

  let id = '' as ElementId;
  doc.transact(() => {
    id = createElement(doc, {
      type: 'note',
      x: Math.round(spot.x - (frame?.x ?? 0)),
      y: Math.round(spot.y - (frame?.y ?? 0)),
      width: size.width,
      height: size.height,
      parentId: frame?.id ?? null,
      data: isFromNote
        ? { variant: noteVariant(source), color: elementColor(source) }
        : { variant: 'sticky', color: DEFAULT_NOTE_COLOR },
      text: '',
    });

    if (frame !== null) {
      const placed = placeChildren(readElements(doc));
      fitFrame(
        doc,
        frame,
        placed.filter((element) => element.parentId === frame.id),
      );
    }

    addArrow(doc, placeChildren(readElements(doc)), {
      ...style,
      source: { elementId: source.id, anchor: 'auto', point: null },
      target: { elementId: id, anchor: 'auto', point: null },
    });
  });
  return { id, box: { ...spot, ...size } };
};
