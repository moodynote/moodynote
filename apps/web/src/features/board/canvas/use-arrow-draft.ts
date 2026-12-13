import type { ElementId } from '@moodynote/shared-types';
import { inkColor } from '@moodynote/ui';
import { useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import {
  ARROW_WIDTH,
  DASH_ARRAY,
  arrowEnds,
  arrowShape,
  arrowStyle,
  endUnder,
  headPath,
  nearestSide,
  readArrow,
  type Arrow,
  type ArrowEnd,
  type ArrowEndKey,
  type ArrowStyle,
} from './arrows';
import type { CanvasElement } from './elements';
import { DRAG_THRESHOLD_PX, type Point } from './geometry';
import { svgRotation, type RotatedRect } from './rotation';

export const ANCHOR_REACH_PX = 22;

type Draft = {
  pointerId: number;
  style: ArrowStyle;
  source: ArrowEnd;
  target: ArrowEnd;
  moving: ArrowEndKey;
  reaimedId: ElementId | null;
  moved: number;
  lastX: number;
  lastY: number;
};

export type ArrowDraft = {
  line: RefObject<SVGPathElement | null>;
  startHead: RefObject<SVGPathElement | null>;
  endHead: RefObject<SVGPathElement | null>;
  holdOutline: RefObject<SVGRectElement | null>;
  aiming: { reaimedId: ElementId | null } | null;
  // Read from a ref, not state: a pointer handler needs the answer before the next render.
  isActive: () => boolean;
  start: (event: ReactPointerEvent) => void;
  reaim: (event: ReactPointerEvent, element: CanvasElement, which: ArrowEndKey) => void;
  extend: (event: ReactPointerEvent) => void;
  finish: () => void;
  cancel: () => void;
};

export const useArrowDraft = ({
  elements,
  style,
  scale,
  toBoardPoint,
  onCommit,
  onReaim,
  onAim,
  onDraft,
}: {
  elements: readonly CanvasElement[];
  style: ArrowStyle;
  scale: number;
  // Null when the point is off the canvas.
  toBoardPoint: (point: Point) => Point | null;
  onCommit: (draft: { source: ArrowEnd; target: ArrowEnd }) => void;
  onReaim: (id: ElementId, which: ArrowEndKey, end: ArrowEnd) => void;
  onAim?: (id: ElementId, which: ArrowEndKey, end: ArrowEnd) => void;
  onDraft?: (draft: { source: ArrowEnd; target: ArrowEnd; style: ArrowStyle } | null) => void;
}): ArrowDraft => {
  const line = useRef<SVGPathElement>(null);
  const startHead = useRef<SVGPathElement>(null);
  const endHead = useRef<SVGPathElement>(null);
  const holdOutline = useRef<SVGRectElement>(null);
  const gesture = useRef<Draft | null>(null);
  const [aiming, setAiming] = useState<{ reaimedId: ElementId | null } | null>(null);

  const boxes = (): Map<ElementId, RotatedRect> =>
    new Map(elements.map((element) => [element.id, element]));

  const endAt = (point: Point, otherEnd: ArrowEnd): ArrowEnd => {
    const end = endUnder(elements, point, ANCHOR_REACH_PX / scale);
    if (end.elementId === null || end.elementId !== otherEnd.elementId || end.anchor !== 'auto') {
      return end;
    }

    const box = boxes().get(end.elementId);
    return box === undefined ? end : { ...end, anchor: nearestSide(box, point) };
  };

  const clear = (): void => {
    line.current?.removeAttribute('d');
    startHead.current?.removeAttribute('d');
    endHead.current?.removeAttribute('d');
    holdOutline.current?.setAttribute('width', '0');
  };

  const outline = (id: ElementId | null): void => {
    const box = id === null ? undefined : boxes().get(id);
    if (box === undefined) {
      holdOutline.current?.setAttribute('width', '0');
      return;
    }

    holdOutline.current?.setAttribute('x', String(box.x));
    holdOutline.current?.setAttribute('y', String(box.y));
    holdOutline.current?.setAttribute('width', String(box.width));
    holdOutline.current?.setAttribute('height', String(box.height));
    holdOutline.current?.setAttribute('transform', svgRotation(box));
  };

  // Written straight onto the paths, not through state, so following the hand renders nothing.
  const draw = (draft: Draft): void => {
    const arrow: Arrow = {
      ...draft.style,
      source: draft.source,
      target: draft.target,
      label: null,
    };
    const ends = arrowEnds(arrow, boxes());
    if (ends === null) return;

    line.current?.setAttribute('stroke', inkColor(draft.style.color));
    line.current?.setAttribute('stroke-width', String(ARROW_WIDTH));
    const dashes = DASH_ARRAY[draft.style.lineStyle];
    if (dashes === undefined) line.current?.removeAttribute('stroke-dasharray');
    else line.current?.setAttribute('stroke-dasharray', dashes);
    startHead.current?.setAttribute('fill', inkColor(draft.style.color));
    endHead.current?.setAttribute('fill', inkColor(draft.style.color));

    const shape = arrowShape(arrow, ends);
    line.current?.setAttribute('d', shape.d);
    startHead.current?.setAttribute(
      'd',
      headPath(draft.style.arrowheadStart, shape.start.at, shape.start.angle),
    );
    endHead.current?.setAttribute(
      'd',
      headPath(draft.style.arrowheadEnd, shape.end.at, shape.end.angle),
    );
    outline(draft[draft.moving].elementId);
  };

  const beginGesture = (
    event: ReactPointerEvent,
    draft: Omit<Draft, 'moved' | 'lastX' | 'lastY'>,
  ) => {
    gesture.current = {
      ...draft,
      moved: 0,
      lastX: event.clientX,
      lastY: event.clientY,
    };
    setAiming({ reaimedId: draft.reaimedId });
    outline(draft[draft.moving].elementId);
  };

  const endGesture = (): Draft | null => {
    const draft = gesture.current;
    gesture.current = null;
    setAiming(null);
    clear();
    if (draft?.reaimedId === null) onDraft?.(null);
    return draft;
  };

  return {
    line,
    startHead,
    endHead,
    holdOutline,
    aiming,
    isActive: () => gesture.current !== null,

    start: (event) => {
      if (event.button !== 0) return;

      const at = toBoardPoint({ x: event.clientX, y: event.clientY });
      if (at === null) return;

      beginGesture(event, {
        pointerId: event.pointerId,
        style,
        source: endAt(at, { elementId: null, anchor: 'auto', point: at }),
        target: { elementId: null, anchor: 'auto', point: at },
        moving: 'target',
        reaimedId: null,
      });
    },

    reaim: (event, element, which) => {
      const arrow = readArrow(element);
      if (event.button !== 0 || arrow === null) return;

      beginGesture(event, {
        pointerId: event.pointerId,
        style: arrowStyle(arrow),
        source: arrow.source,
        target: arrow.target,
        moving: which,
        reaimedId: element.id,
      });
    },

    extend: (event) => {
      const draft = gesture.current;
      if (draft?.pointerId !== event.pointerId) return;

      draft.moved += Math.abs(event.clientX - draft.lastX) + Math.abs(event.clientY - draft.lastY);
      draft.lastX = event.clientX;
      draft.lastY = event.clientY;

      const at = toBoardPoint({ x: event.clientX, y: event.clientY });
      if (at === null) return;

      draft[draft.moving] = endAt(at, draft.moving === 'source' ? draft.target : draft.source);
      draw(draft);
      if (draft.moved < DRAG_THRESHOLD_PX) return;
      if (draft.reaimedId !== null) onAim?.(draft.reaimedId, draft.moving, draft[draft.moving]);
      else onDraft?.({ source: draft.source, target: draft.target, style: draft.style });
    },

    finish: () => {
      const draft = endGesture();

      if (draft === null || draft.moved < DRAG_THRESHOLD_PX) return;

      if (draft.reaimedId !== null) onReaim(draft.reaimedId, draft.moving, draft[draft.moving]);
      else onCommit({ source: draft.source, target: draft.target });
    },

    cancel: () => {
      endGesture();
    },
  };
};
