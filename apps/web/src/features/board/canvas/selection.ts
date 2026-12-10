import type { ElementId } from '@moodynote/shared-types';
import { arrowWithin } from './arrows';
import type { CanvasElement } from './elements';
import type { Bounds, Rect, Viewport } from './geometry';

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
  const overlapWidth =
    Math.min(rect.x + rect.width, element.x + element.width) - Math.max(rect.x, element.x);
  const overlapHeight =
    Math.min(rect.y + rect.height, element.y + element.height) - Math.max(rect.y, element.y);
  if (overlapWidth <= 0 || overlapHeight <= 0) return false;

  const area = element.width * element.height;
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

  const x = Math.min(...elements.map((element) => element.x));
  const y = Math.min(...elements.map((element) => element.y));

  return {
    x,
    y,
    width: Math.max(...elements.map((element) => element.x + element.width)) - x,
    height: Math.max(...elements.map((element) => element.y + element.height)) - y,
  };
};

// In board units: a selected element's outline is drawn inside the zoomed layer.
const ELEMENT_OUTLINE_EXTENT = 4;

const OUTLINE_GAP_PX = 4;

export const outlineBox = (box: Rect, viewport: Viewport): Bounds => {
  const clearance =
    ELEMENT_OUTLINE_EXTENT * viewport.scale + OUTLINE_GAP_PX * Math.max(1, viewport.scale);

  return {
    left: box.x * viewport.scale + viewport.x - clearance,
    top: box.y * viewport.scale + viewport.y - clearance,
    width: box.width * viewport.scale + clearance * 2,
    height: box.height * viewport.scale + clearance * 2,
  };
};

export const selectionBounds = (
  elements: readonly CanvasElement[],
  selection: readonly ElementId[],
): Rect | null => boundsOf(elements.filter((element) => selection.includes(element.id)));
