import type { ElementId } from '@moodynote/shared-types';
import { readArrow } from '../board/canvas/arrows';
import type { CanvasElement } from '../board/canvas/elements';
import type { Rect } from '../board/canvas/geometry';
import { footprint } from '../board/canvas/rotation';

const BOARD_MARGIN = 48;
const FRAME_MARGIN = 24;
const TAGS_HEIGHT = 26;
const EMPTY_BOARD_REGION: Rect = { x: 0, y: 0, width: 640, height: 400 };

// Elements must be placed: children in board coordinates, arrows with their bounds.
export const exportRegion = (
  elements: readonly CanvasElement[],
  includedIds: ReadonlySet<ElementId> | null = null,
  margin = includedIds === null ? BOARD_MARGIN : FRAME_MARGIN,
): Rect => {
  const shown =
    includedIds === null ? elements : elements.filter((element) => includedIds.has(element.id));
  if (shown.length === 0) return EMPTY_BOARD_REGION;

  let left = Number.POSITIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  for (const element of shown) {
    const box = footprint(element);
    left = Math.min(left, box.x);
    top = Math.min(top, box.y);
    right = Math.max(right, box.x + box.width);
    bottom = Math.max(bottom, box.y + box.height + (element.tags.length > 0 ? TAGS_HEIGHT : 0));
  }

  return {
    x: Math.floor(left - margin),
    y: Math.floor(top - margin),
    width: Math.ceil(right - left + margin * 2),
    height: Math.ceil(bottom - top + margin * 2),
  };
};

export const frameContents = (
  elements: readonly CanvasElement[],
  frameId: ElementId,
): Set<ElementId> => {
  const contentIds = new Set<ElementId>([frameId]);
  for (const element of elements) if (element.parentId === frameId) contentIds.add(element.id);

  for (const element of elements) {
    const arrow = readArrow(element);
    const source = arrow?.source.elementId ?? null;
    const target = arrow?.target.elementId ?? null;
    if (source !== null && target !== null && contentIds.has(source) && contentIds.has(target)) {
      contentIds.add(element.id);
    }
  }
  return contentIds;
};

// The largest canvas every browser can draw, by side and by area.
const MAX_CANVAS_SIDE = 8192;
const MAX_CANVAS_PIXELS = 32 * 1024 * 1024;

const PREFERRED_PIXEL_RATIO = 2;

export const pixelRatio = (region: { width: number; height: number }): number =>
  Math.min(
    PREFERRED_PIXEL_RATIO,
    MAX_CANVAS_SIDE / Math.max(region.width, region.height),
    Math.sqrt(MAX_CANVAS_PIXELS / (region.width * region.height)),
  );
