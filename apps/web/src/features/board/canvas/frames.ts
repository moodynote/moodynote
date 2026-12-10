import { asDataMap, createElement, ELEMENT_FIELD, updateElement } from '@moodynote/board-doc';
import type { ElementId } from '@moodynote/shared-types';
import { NOTE_PALETTE, paperColor } from '@moodynote/ui';
import type * as Y from 'yjs';
import { moveElement, setElementData, type CanvasElement } from './elements';
import type { Point, Rect } from './geometry';
import type { Size } from './sizing';

export const FRAME_WIDTH = 560;
export const FRAME_HEIGHT = 400;

export const FRAME_TITLE_HEIGHT = 32;

export const FRAME_PADDING = 16;

// The grey of the note palette.
export const DEFAULT_FRAME_COLOR: string = NOTE_PALETTE[7].hex;

export type Frame = { title: string | null; color: string };

export const readFrame = (element: CanvasElement): Frame | null => {
  if (element.type !== 'frame') return null;

  const data = asDataMap(element.node.get(ELEMENT_FIELD.data));
  const title = data?.get('title');
  const color = data?.get('color');

  return {
    title: typeof title === 'string' && title !== '' ? title : null,
    color: typeof color === 'string' ? paperColor(color) : DEFAULT_FRAME_COLOR,
  };
};

export const addFrame = (doc: Y.Doc, position: Point): ElementId =>
  createElement(doc, {
    type: 'frame',
    x: Math.round(position.x),
    y: Math.round(position.y),
    width: FRAME_WIDTH,
    height: FRAME_HEIGHT,
    data: { title: null, color: DEFAULT_FRAME_COLOR },
  });

export const setFrameTitle = (doc: Y.Doc, id: ElementId, title: string): void => {
  setElementData(doc, id, { title: title.trim() === '' ? null : title.trim() });
};

const covers = (box: Rect, point: Point): boolean =>
  point.x >= box.x &&
  point.x <= box.x + box.width &&
  point.y >= box.y &&
  point.y <= box.y + box.height;

const centreOf = (box: Rect): Point => ({
  x: box.x + box.width / 2,
  y: box.y + box.height / 2,
});

// Children are stored relative to their frame; the result is in board coordinates.
export const placeChildren = (elements: readonly CanvasElement[]): CanvasElement[] => {
  const frames = new Map<ElementId, CanvasElement>();
  for (const element of elements) {
    if (element.type === 'frame') frames.set(element.id, element);
  }
  if (frames.size === 0) return [...elements];

  const parentOf = (element: CanvasElement): CanvasElement | undefined =>
    element.parentId === null ? undefined : frames.get(element.parentId);

  const childrenByFrame = new Map<ElementId, CanvasElement[]>();
  const unframed: CanvasElement[] = [];

  for (const element of elements) {
    const parent = parentOf(element);
    if (parent === undefined) {
      unframed.push(element);
      continue;
    }

    const placed = { ...element, x: element.x + parent.x, y: element.y + parent.y };
    childrenByFrame.set(parent.id, [...(childrenByFrame.get(parent.id) ?? []), placed]);
  }

  return unframed.flatMap((element) =>
    element.type === 'frame' ? [element, ...(childrenByFrame.get(element.id) ?? [])] : [element],
  );
};

export const frameFor = (
  elements: readonly CanvasElement[],
  box: Rect,
  elementId: ElementId,
): CanvasElement | null => {
  if (elements.find((element) => element.id === elementId)?.type === 'frame') return null;

  const middle = centreOf(box);

  for (let index = elements.length - 1; index >= 0; index -= 1) {
    const element = elements[index];
    if (element?.type !== 'frame' || element.id === elementId) continue;
    if (covers(element, middle)) return element;
  }

  return null;
};

export const reframe = (
  doc: Y.Doc,
  element: CanvasElement,
  frame: CanvasElement | null,
): boolean => {
  const nextParentId = frame?.id ?? null;
  if (nextParentId === element.parentId) return false;

  updateElement(doc, element.id, {
    parentId: nextParentId,
    x: Math.round(element.x - (frame?.x ?? 0)),
    y: Math.round(element.y - (frame?.y ?? 0)),
  });
  return true;
};

export const frameOf = (
  elements: readonly CanvasElement[],
  element: CanvasElement,
): CanvasElement | null =>
  element.parentId === null
    ? null
    : (elements.find((entry) => entry.id === element.parentId && entry.type === 'frame') ?? null);

export const moveFramed = (
  doc: Y.Doc,
  elements: readonly CanvasElement[],
  element: CanvasElement,
  dx: number,
  dy: number,
): void => {
  const frame = frameOf(elements, element);
  moveElement(doc, element.id, element.x + dx - (frame?.x ?? 0), element.y + dy - (frame?.y ?? 0));
};

export const minFrameSize = (elements: readonly CanvasElement[], frame: CanvasElement): Size => {
  let width = 0;
  let height = 0;

  for (const element of elements) {
    if (element.parentId !== frame.id) continue;
    width = Math.max(width, element.x + element.width - frame.x + FRAME_PADDING);
    height = Math.max(height, element.y + element.height - frame.y + FRAME_PADDING);
  }

  return { width, height };
};

export const placeFramed = (
  doc: Y.Doc,
  elements: readonly CanvasElement[],
  element: CanvasElement,
  x: number,
  y: number,
): void => {
  const frame = frameOf(elements, element);
  moveElement(doc, element.id, x - (frame?.x ?? 0), y - (frame?.y ?? 0));
};

export const fitFrame = (
  doc: Y.Doc,
  frame: CanvasElement,
  children: readonly CanvasElement[],
): void => {
  if (children.length === 0) return;

  const left = Math.min(frame.x, ...children.map((child) => child.x - FRAME_PADDING));
  const top = Math.min(frame.y, ...children.map((child) => child.y - FRAME_PADDING));
  const right = Math.max(
    frame.x + frame.width,
    ...children.map((child) => child.x + child.width + FRAME_PADDING),
  );
  const bottom = Math.max(
    frame.y + frame.height,
    ...children.map((child) => child.y + child.height + FRAME_PADDING),
  );

  const covered =
    left === frame.x &&
    top === frame.y &&
    right - left === frame.width &&
    bottom - top === frame.height;
  if (covered) return;

  updateElement(doc, frame.id, {
    x: Math.round(left),
    y: Math.round(top),
    width: Math.round(right - left),
    height: Math.round(bottom - top),
  });

  if (left === frame.x && top === frame.y) return;
  for (const child of children) {
    moveElement(doc, child.id, Math.round(child.x - left), Math.round(child.y - top));
  }
};

export const settleDrop = (
  doc: Y.Doc,
  elements: readonly CanvasElement[],
  dropped: readonly CanvasElement[],
): void => {
  const parentIds = new Map<ElementId, ElementId | null>(
    elements.map((element) => [element.id, element.parentId]),
  );

  doc.transact(() => {
    for (const element of dropped) {
      const frame = frameFor(elements, element, element.id);
      reframe(doc, element, frame);
      parentIds.set(element.id, frame?.id ?? null);
    }

    const receivingFrameIds = new Set(
      dropped.map((element) => parentIds.get(element.id)).filter((id) => id != null),
    );

    for (const id of receivingFrameIds) {
      const frame = elements.find((element) => element.id === id);
      if (frame === undefined) continue;
      fitFrame(
        doc,
        frame,
        elements.filter((element) => parentIds.get(element.id) === id),
      );
    }
  });
};

export const framedBy = (
  elements: readonly CanvasElement[],
  ids: readonly ElementId[],
): ElementId[] =>
  elements
    .filter((element) => element.parentId !== null && ids.includes(element.parentId))
    .map((element) => element.id);

export const movesWithFrame = (element: CanvasElement, movingIds: readonly ElementId[]): boolean =>
  element.parentId !== null && movingIds.includes(element.parentId);
