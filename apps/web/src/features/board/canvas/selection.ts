import type { ElementId } from '@moodynote/shared-types';
import { arrowWithin } from './arrows';
import type { CanvasElement } from './elements';
import type { Bounds, Point, Rect, Viewport } from './geometry';
import { footprint, type RotatedRect } from './rotation';

export const toggleSelection = (
  selection: readonly ElementId[],
  id: ElementId,
  additive: boolean,
): ElementId[] => {
  if (!additive) return [id];
  return selection.includes(id) ? selection.filter((entry) => entry !== id) : [...selection, id];
};

const MIN_MARQUEE_COVERAGE = 0.3;

const coveredBy = (rect: Rect, element: CanvasElement): boolean => {
  const box = footprint(element);
  const overlapWidth = Math.min(rect.x + rect.width, box.x + box.width) - Math.max(rect.x, box.x);
  const overlapHeight =
    Math.min(rect.y + rect.height, box.y + box.height) - Math.max(rect.y, box.y);
  if (overlapWidth <= 0 || overlapHeight <= 0) return false;

  const area = box.width * box.height;
  return area === 0 || (overlapWidth * overlapHeight) / area >= MIN_MARQUEE_COVERAGE;
};

// Keeps render order, so a copied group pastes back in the same layering.
export const elementsWithin = (
  elements: readonly CanvasElement[],
  rect: Rect,
): readonly ElementId[] =>
  elements
    .filter((element) =>
      element.type === 'arrow'
        ? arrowWithin(element, rect, MIN_MARQUEE_COVERAGE)
        : coveredBy(rect, element),
    )
    .map(({ id }) => id);

export const withSelection = (
  selection: readonly ElementId[],
  added: readonly ElementId[],
): ElementId[] => [...selection, ...added.filter((id) => !selection.includes(id))];

export const boundsOf = (elements: readonly CanvasElement[]): Rect | null => {
  if (elements.length === 0) return null;

  const boxes = elements.map(footprint);
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));

  return {
    x,
    y,
    width: Math.max(...boxes.map((box) => box.x + box.width)) - x,
    height: Math.max(...boxes.map((box) => box.y + box.height)) - y,
  };
};

// In board units: a selected element's outline is drawn inside the zoomed layer.
const ELEMENT_OUTLINE_EXTENT = 4;

const OUTLINE_GAP_PX = 4;

export const outlineBox = (card: RotatedRect, viewport: Viewport): Bounds => {
  const box = footprint(card);
  const clearance =
    ELEMENT_OUTLINE_EXTENT * viewport.scale + OUTLINE_GAP_PX * Math.max(1, viewport.scale);

  return {
    left: box.x * viewport.scale + viewport.x - clearance,
    top: box.y * viewport.scale + viewport.y - clearance,
    width: box.width * viewport.scale + clearance * 2,
    height: box.height * viewport.scale + clearance * 2,
  };
};

/** The corner a copy is placed by, which takes no account of rotation. */
export const copyCorner = (
  elements: readonly CanvasElement[],
  selection: readonly ElementId[],
): Point | null => {
  const copied = elements.filter((element) => selection.includes(element.id));
  return copied.length === 0
    ? null
    : {
        x: Math.min(...copied.map((element) => element.x)),
        y: Math.min(...copied.map((element) => element.y)),
      };
};

export const selectionBounds = (
  elements: readonly CanvasElement[],
  selection: readonly ElementId[],
): Rect | null => boundsOf(elements.filter((element) => selection.includes(element.id)));
