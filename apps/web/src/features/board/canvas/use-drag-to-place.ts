import {
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { DRAG_THRESHOLD_PX, type Point } from './geometry';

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

// The drop is null for a click.
export const useDragToPlace = (onPlace: (drop: Point | null) => void): DragToPlace => {
  const [point, setPoint] = useState<Point | null>(null);
  const gesture = useRef<{ pointerId: number; start: Point; dragging: boolean } | null>(null);
  const wasPlacedByDrag = useRef(false);

  const reset = () => {
    gesture.current = null;
    setPoint(null);
  };

  return {
    point,
    handlers: {
      onClick: (event) => {
        // A drag's release also clicks the captured button. A keyboard click has a detail of 0.
        if (event.detail !== 0 && wasPlacedByDrag.current) {
          wasPlacedByDrag.current = false;
          return;
        }
        onPlace(null);
      },

      onPointerCancel: reset,

      onPointerDown: (event) => {
        if (event.button !== 0) return;
        wasPlacedByDrag.current = false;
        gesture.current = {
          pointerId: event.pointerId,
          start: { x: event.clientX, y: event.clientY },
          dragging: false,
        };
        event.currentTarget.setPointerCapture(event.pointerId);
      },

      onPointerMove: (event) => {
        const active = gesture.current;
        if (active?.pointerId !== event.pointerId) return;

        if (!active.dragging) {
          const distanceMoved =
            Math.abs(event.clientX - active.start.x) + Math.abs(event.clientY - active.start.y);
          if (distanceMoved < DRAG_THRESHOLD_PX) return;
          active.dragging = true;
        }
        setPoint({ x: event.clientX, y: event.clientY });
      },

      onPointerUp: (event) => {
        const active = gesture.current;
        reset();
        if (active?.pointerId !== event.pointerId || !active.dragging) return;

        wasPlacedByDrag.current = true;
        onPlace({ x: event.clientX, y: event.clientY });
      },
    },
  };
};
