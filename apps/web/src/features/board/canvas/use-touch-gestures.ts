import type { ElementId } from '@moodynote/shared-types';
import { useEffect, useRef, type RefObject } from 'react';
import type { Point } from './geometry';
import { LONG_PRESS_MS, beyondSlop, pinchStep, touchRole } from './touch';

export type TouchHandlers = {
  toolInHand: () => boolean;
  isSelected: (id: ElementId) => boolean;
  select: (id: ElementId) => void;
  clearSelection: () => void;
  startMarquee: (at: Point) => void;
  cancelOneFinger: () => void;
  panBy: (dx: number, dy: number) => void;
  pinch: (from: Point, to: Point, ratio: number) => void;
};

type Finger = {
  pointerId: number;
  start: Point;
  last: Point;
  mode: 'pressing' | 'panning' | 'marquee' | 'handed';
  card: { id: ElementId; node: Element } | null;
  timer: number | null;
};

const HOLD_VIBRATION_MS = 10;

export const useTouchGestures = (
  surface: RefObject<HTMLElement | null>,
  handlers: TouchHandlers,
): void => {
  const latestHandlers = useRef(handlers);
  latestHandlers.current = handlers;

  useEffect(() => {
    const surfaceElement = surface.current;
    if (surfaceElement === null) return undefined;

    const fingers = new Map<number, Point>();
    let singleFinger: Finger | null = null;
    let isTwoFingerGesture = false;
    let pair: { ids: [number, number]; at: [Point, Point] } | null = null;
    const handedOnPresses = new WeakSet<Event>();

    const stopTimer = () => {
      if (singleFinger?.timer !== null && singleFinger?.timer !== undefined)
        window.clearTimeout(singleFinger.timer);
      if (singleFinger !== null) singleFinger.timer = null;
    };

    const onLongPress = () => {
      const finger = singleFinger;
      if (finger?.mode !== 'pressing') return;
      finger.timer = null;
      navigator.vibrate?.(HOLD_VIBRATION_MS);
      if (finger.card === null) {
        finger.mode = 'marquee';
        latestHandlers.current.startMarquee(finger.start);
        return;
      }
      finger.mode = 'handed';
      const handedPress = new PointerEvent('pointerdown', {
        bubbles: true,
        cancelable: true,
        composed: true,
        pointerId: finger.pointerId,
        pointerType: 'touch',
        isPrimary: true,
        button: 0,
        buttons: 1,
        clientX: finger.last.x,
        clientY: finger.last.y,
      });
      handedOnPresses.add(handedPress);
      finger.card.node.dispatchEvent(handedPress);
    };

    const onDown = (event: PointerEvent) => {
      if (event.pointerType !== 'touch' || handedOnPresses.has(event)) return;
      const target = event.target instanceof Element ? event.target : null;
      const card = target?.closest('[data-element-id]') ?? null;
      const onBoard =
        target === surfaceElement ||
        card !== null ||
        (target?.closest('[data-board-world]') ?? null) !== null;
      if (!onBoard) return;
      const point = { x: event.clientX, y: event.clientY };
      fingers.set(event.pointerId, point);

      if (fingers.size >= 2 || isTwoFingerGesture) {
        event.stopPropagation();
        surfaceElement.setPointerCapture(event.pointerId);
        if (!isTwoFingerGesture) {
          isTwoFingerGesture = true;
          stopTimer();
          if (singleFinger?.mode !== 'handed') latestHandlers.current.cancelOneFinger();
        }
        const [first, second] = [...fingers.entries()];
        if (first !== undefined && second !== undefined) {
          pair = { ids: [first[0], second[0]], at: [first[1], second[1]] };
        }
        return;
      }

      const id = (card?.getAttribute('data-element-id') ?? null) as ElementId | null;
      const role = touchRole({
        onBoard,
        onHandle: (target?.closest('[data-handle]') ?? null) !== null,
        toolInHand: latestHandlers.current.toolInHand(),
        elementSelected: id === null ? null : latestHandlers.current.isSelected(id),
      });
      if (role !== 'board') return;

      event.stopPropagation();
      surfaceElement.setPointerCapture(event.pointerId);
      singleFinger = {
        pointerId: event.pointerId,
        start: point,
        last: point,
        mode: 'pressing',
        card: id === null || card === null ? null : { id, node: card },
        timer: window.setTimeout(onLongPress, LONG_PRESS_MS),
      };
    };

    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== 'touch' || !fingers.has(event.pointerId)) return;
      const point = { x: event.clientX, y: event.clientY };
      fingers.set(event.pointerId, point);

      if (isTwoFingerGesture) {
        event.stopPropagation();
        if (!pair?.ids.includes(event.pointerId)) return;
        const nextPoints: [Point, Point] = [
          fingers.get(pair.ids[0]) ?? pair.at[0],
          fingers.get(pair.ids[1]) ?? pair.at[1],
        ];
        const step = pinchStep(pair.at, nextPoints);
        pair = { ids: pair.ids, at: nextPoints };
        latestHandlers.current.pinch(step.from, step.to, step.ratio);
        return;
      }

      const finger = singleFinger;
      if (finger?.pointerId !== event.pointerId) return;
      if (finger.mode === 'pressing' && beyondSlop(finger.start, point)) {
        stopTimer();
        finger.mode = 'panning';
      }
      if (finger.mode === 'panning') {
        event.stopPropagation();
        latestHandlers.current.panBy(point.x - finger.last.x, point.y - finger.last.y);
      }
      finger.last = point;
    };

    const onEnd = (event: PointerEvent) => {
      if (event.pointerType !== 'touch' || !fingers.has(event.pointerId)) return;
      fingers.delete(event.pointerId);

      if (isTwoFingerGesture) {
        pair = null;
        if (fingers.size === 0) {
          isTwoFingerGesture = false;
          singleFinger = null;
        }
        return;
      }

      const finger = singleFinger;
      if (finger?.pointerId !== event.pointerId) return;
      stopTimer();
      if (finger.mode === 'pressing' && event.type === 'pointerup') {
        if (finger.card === null) latestHandlers.current.clearSelection();
        else latestHandlers.current.select(finger.card.id);
      }
      singleFinger = null;
    };

    // Safari's own pinch would zoom the page under the board.
    const preventPageZoom = (event: Event) => event.preventDefault();

    surfaceElement.addEventListener('pointerdown', onDown, true);
    surfaceElement.addEventListener('pointermove', onMove, true);
    surfaceElement.addEventListener('pointerup', onEnd, true);
    surfaceElement.addEventListener('pointercancel', onEnd, true);
    document.addEventListener('gesturestart', preventPageZoom);
    return () => {
      stopTimer();
      surfaceElement.removeEventListener('pointerdown', onDown, true);
      surfaceElement.removeEventListener('pointermove', onMove, true);
      surfaceElement.removeEventListener('pointerup', onEnd, true);
      surfaceElement.removeEventListener('pointercancel', onEnd, true);
      document.removeEventListener('gesturestart', preventPageZoom);
    };
  }, [surface]);
};
