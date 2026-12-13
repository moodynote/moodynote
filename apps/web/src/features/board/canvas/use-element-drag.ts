import type { ElementId } from '@moodynote/shared-types';
import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { isPinned, readArrow } from './arrows';
import type { CanvasElement } from './elements';
import { DRAG_THRESHOLD_PX, snappedToGrid, type Point, type Rect } from './geometry';
import { footprint } from './rotation';

const CLICK_HOLD_LIMIT_MS = 400;

export type ElementDrag = {
  dragging: boolean;
  onPointerDown: (event: ReactPointerEvent) => void;
  onPointerMove: (event: ReactPointerEvent) => void;
  onPointerUp: () => void;
  onPointerCancel: () => void;
};

export const useElementDrag = ({
  element,
  selected,
  grouped,
  boardTakesPress,
  snapToGrid,
  scaleNow,
  toBoardPoint,
  onSelect,
  onMoveBy,
  onAlign,
  onDrop,
  onPress,
  onOpen,
  heldByOther,
  readOnly,
  onHold,
  onRelease,
}: {
  element: CanvasElement;
  selected: boolean;
  heldByOther: boolean;
  readOnly: boolean;
  onHold?: (id: ElementId) => void;
  onRelease?: () => void;
  grouped: boolean;
  boardTakesPress: boolean;
  snapToGrid: boolean;
  scaleNow: () => number;
  toBoardPoint: (point: Point) => Point | null;
  onSelect: (id: ElementId, additive: boolean) => void;
  onMoveBy: (id: ElementId, dx: number, dy: number) => void;
  // Null on an axis where no neighbour is near. Called with null to take the guides down.
  onAlign?: (target: Rect | null) => { x: number | null; y: number | null } | null;
  onDrop?: (id: ElementId) => void;
  onPress?: (point: Point) => void;
  onOpen?: () => void;
}): ElementDrag => {
  const [dragging, setDragging] = useState(false);
  const gesture = useRef<{
    pointerId: number;
    lastX: number;
    lastY: number;
    moved: number;
    pressedAt: number;
    holding: boolean;
    wasSelected: boolean;
    additive: boolean;
    gripX: number;
    gripY: number;
  } | null>(null);

  const arrow = element.type === 'arrow' ? readArrow(element) : null;
  const pinnedAlone = !grouped && arrow !== null && isPinned(arrow);

  return {
    dragging,

    onPointerDown: (event) => {
      if (event.button !== 0 || boardTakesPress) return;
      event.stopPropagation();

      const wasSelected = selected;
      onPress?.({ x: event.clientX, y: event.clientY });
      if (!selected || event.shiftKey) onSelect(element.id, event.shiftKey);
      if (element.locked || heldByOther) return;

      const pressPoint = toBoardPoint({ x: event.clientX, y: event.clientY });
      if (pressPoint === null) return;

      gesture.current = {
        pointerId: event.pointerId,
        lastX: event.clientX,
        lastY: event.clientY,
        moved: 0,
        pressedAt: Date.now(),
        holding: false,
        wasSelected,
        additive: event.shiftKey,
        gripX: pressPoint.x - element.x,
        gripY: pressPoint.y - element.y,
      };
      event.currentTarget.setPointerCapture(event.pointerId);
    },

    onPointerMove: (event) => {
      const active = gesture.current;
      if (active?.pointerId !== event.pointerId) return;

      const scale = scaleNow();
      active.moved += Math.abs(event.clientX - active.lastX) / scale;
      active.moved += Math.abs(event.clientY - active.lastY) / scale;
      active.lastX = event.clientX;
      active.lastY = event.clientY;
      if (readOnly || pinnedAlone) return;
      if (active.moved >= DRAG_THRESHOLD_PX && !dragging) setDragging(true);
      if (active.moved >= DRAG_THRESHOLD_PX && !active.holding) {
        active.holding = true;
        onHold?.(element.id);
      }

      const pointerOnBoard = toBoardPoint({ x: event.clientX, y: event.clientY });
      if (pointerOnBoard === null) return;

      const isFreeMove = event.altKey;
      const targetX = pointerOnBoard.x - active.gripX;
      const targetY = pointerOnBoard.y - active.gripY;
      const target = footprint({ ...element, x: targetX, y: targetY });
      const aligned = onAlign?.(isFreeMove ? null : target) ?? null;
      const settled = (value: number) => (snapToGrid && !isFreeMove ? snappedToGrid(value) : value);
      const toX = targetX + (aligned?.x ?? settled(target.x)) - target.x;
      const toY = targetY + (aligned?.y ?? settled(target.y)) - target.y;
      onMoveBy(element.id, toX - element.x, toY - element.y);
    },

    onPointerUp: () => {
      const active = gesture.current;
      gesture.current = null;
      setDragging(false);
      onAlign?.(null);
      if (active === null) return;
      if (active.holding) onRelease?.();

      if (active.moved >= DRAG_THRESHOLD_PX) {
        if (!readOnly) onDrop?.(element.id);
        return;
      }
      if (active.additive || !active.wasSelected) return;
      if (Date.now() - active.pressedAt > CLICK_HOLD_LIMIT_MS) return;

      if (grouped) onSelect(element.id, false);
      else onOpen?.();
    },

    onPointerCancel: () => {
      const active = gesture.current;
      gesture.current = null;
      setDragging(false);
      onAlign?.(null);
      if (active?.holding) onRelease?.();
    },
  };
};
