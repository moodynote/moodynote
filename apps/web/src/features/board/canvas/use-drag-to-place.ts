import {
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import { DRAG_THRESHOLD_PX, type Point } from './geometry';
import { beyondSlop } from './touch';

export type PlacementHandlers = {
  onClick: (event: ReactMouseEvent<HTMLElement>) => void;
  onPointerCancel: () => void;
  onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void;
  onPointerMove: (event: ReactPointerEvent<HTMLElement>) => void;
  onPointerUp: (event: ReactPointerEvent<HTMLElement>) => void;
};

export type DragToPlace = {
  point: Point | null;
  handlers: PlacementHandlers;
};

type Gesture = {
  pointerId: number;
  start: Point;
  barScrollLeft: number;
  hasMoved: boolean;
  dragging: boolean;
};

const hasLeftStart = (start: Point, event: ReactPointerEvent<HTMLElement>): boolean => {
  const position = { x: event.clientX, y: event.clientY };
  if (event.pointerType === 'touch') return beyondSlop(start, position);

  return Math.abs(position.x - start.x) + Math.abs(position.y - start.y) >= DRAG_THRESHOLD_PX;
};

const isOnScrollingBar = (bar: HTMLElement, event: ReactPointerEvent<HTMLElement>): boolean => {
  if (event.pointerType === 'mouse' || bar.scrollWidth <= bar.clientWidth) return false;
  const { top, bottom } = bar.getBoundingClientRect();

  return event.clientY >= top && event.clientY <= bottom;
};

/**
 * Places by a click, whose drop is null, or by a drag. A finger scrolls the bar for as long as it
 * stays on it, since Safari cancels the drag of an element that lets the browser scroll.
 */
export const useDragToPlace = (
  onPlace: (drop: Point | null) => void,
  barRef?: RefObject<HTMLElement | null>,
): DragToPlace => {
  const [point, setPoint] = useState<Point | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const hasJustMoved = useRef(false);

  const reset = () => {
    gesture.current = null;
    setPoint(null);
  };

  return {
    point,
    handlers: {
      onClick: (event) => {
        // A drag's release also clicks the captured button. A keyboard click has a detail of 0.
        if (event.detail !== 0 && hasJustMoved.current) {
          hasJustMoved.current = false;
          return;
        }
        onPlace(null);
      },

      onPointerCancel: reset,

      onPointerDown: (event) => {
        if (event.button !== 0) return;
        hasJustMoved.current = false;
        gesture.current = {
          pointerId: event.pointerId,
          start: { x: event.clientX, y: event.clientY },
          barScrollLeft: barRef?.current?.scrollLeft ?? 0,
          hasMoved: false,
          dragging: false,
        };
        event.currentTarget.setPointerCapture(event.pointerId);
      },

      onPointerMove: (event) => {
        const active = gesture.current;
        if (active?.pointerId !== event.pointerId) return;

        active.hasMoved ||= hasLeftStart(active.start, event);
        if (!active.hasMoved) return;

        const bar = barRef?.current ?? null;
        if (!active.dragging && bar !== null && isOnScrollingBar(bar, event)) {
          bar.scrollLeft = active.barScrollLeft - (event.clientX - active.start.x);
          return;
        }
        active.dragging = true;
        setPoint({ x: event.clientX, y: event.clientY });
      },

      onPointerUp: (event) => {
        const active = gesture.current;
        reset();
        if (active?.pointerId !== event.pointerId) return;

        hasJustMoved.current = active.hasMoved;
        if (!active.dragging) return;
        onPlace({ x: event.clientX, y: event.clientY });
      },
    },
  };
};
