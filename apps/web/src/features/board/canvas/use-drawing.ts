import { useRef, type PointerEvent as ReactPointerEvent, type RefObject } from 'react';
import { isShapeTool, isStrokeTool, shapePath, type CanvasTool, type Shape } from './drawing';
import type { Point } from './geometry';
import { createStabiliser, type Stabiliser } from './stabiliser';
import { strokePath, type PressureSource, type Stroke, type StrokeTool } from './stroke';

type Drawing = {
  kind: 'stroke';
  pointerId: number;
  tool: StrokeTool;
  color: string;
  size: number;
  pressureFrom: PressureSource;
  points: number[];
  stabiliser: Stabiliser;
};

type Shaping = { kind: 'shape'; pointerId: number } & Shape;

type Erasing = { kind: 'erase'; pointerId: number };

const SHAPE_MIN_SPAN = 2;

export type DrawingGestures = {
  path: RefObject<SVGPathElement | null>;
  isActive: () => boolean;
  start: (event: ReactPointerEvent) => void;
  extend: (event: ReactPointerEvent) => void;
  finish: () => void;
  cancel: () => void;
};

// No React state here: a render for every sample would redraw the whole board.
export const useDrawing = ({
  tool,
  color,
  size,
  scale,
  toBoardPoint,
  snap,
  onCommit,
  onCommitShape,
  onErase,
}: {
  tool: CanvasTool;
  color: string;
  size: number;
  scale: number;
  // Null when the point is off the canvas.
  toBoardPoint: (point: Point) => Point | null;
  snap: (point: Point) => Point;
  onCommit: (stroke: Stroke, scale: number) => void;
  onCommitShape: (shape: Shape) => void;
  onErase: (point: Point) => void;
}): DrawingGestures => {
  const path = useRef<SVGPathElement>(null);
  const gesture = useRef<Drawing | Shaping | Erasing | null>(null);

  const draw = (stroke: Stroke): void => {
    path.current?.setAttribute('d', strokePath(stroke, false));
  };

  const drawShape = (shape: Shape): void => {
    path.current?.setAttribute('d', shapePath(shape));
  };

  const batchOf = (event: ReactPointerEvent): PointerEvent[] => {
    const nativeEvent = event.nativeEvent;
    const batch =
      typeof nativeEvent.getCoalescedEvents === 'function' ? nativeEvent.getCoalescedEvents() : [];
    return batch.length > 0 ? batch : [nativeEvent];
  };

  const samplesFrom = (
    event: ReactPointerEvent,
    stabiliser: Stabiliser,
    pressureFrom: PressureSource,
  ): number[] => {
    const samples: number[] = [];

    for (const sample of batchOf(event)) {
      const boardPoint = toBoardPoint({ x: sample.clientX, y: sample.clientY });
      if (boardPoint === null) continue;
      const pressure = pressureFrom === 'device' && sample.pressure > 0 ? sample.pressure : null;
      const stabilised = stabiliser.next(boardPoint, pressure, sample.timeStamp);
      samples.push(stabilised.x, stabilised.y, stabilised.pressure);
    }

    return samples;
  };

  const eraseAlong = (event: ReactPointerEvent): void => {
    for (const sample of batchOf(event)) {
      const boardPoint = toBoardPoint({ x: sample.clientX, y: sample.clientY });
      if (boardPoint !== null) onErase(boardPoint);
    }
  };

  return {
    path,
    isActive: () => gesture.current !== null,

    start: (event) => {
      if (event.button !== 0) return;

      if (tool === 'eraser') {
        gesture.current = { kind: 'erase', pointerId: event.pointerId };
        eraseAlong(event);
        return;
      }

      if (isShapeTool(tool)) {
        const boardPoint = toBoardPoint({ x: event.clientX, y: event.clientY });
        if (boardPoint === null) return;

        const corner = snap(boardPoint);
        const started: Shaping = {
          kind: 'shape',
          pointerId: event.pointerId,
          tool,
          color,
          size,
          from: corner,
          to: corner,
        };
        gesture.current = started;
        drawShape(started);
        return;
      }

      if (!isStrokeTool(tool)) return;

      // Only a stylus reports real pressure; a mouse reports a constant.
      const pressureFrom: PressureSource = event.pointerType === 'pen' ? 'device' : 'velocity';
      const stabiliser = createStabiliser();
      const started: Drawing = {
        kind: 'stroke',
        pointerId: event.pointerId,
        tool,
        color,
        size,
        pressureFrom,
        stabiliser,
        points: samplesFrom(event, stabiliser, pressureFrom),
      };

      gesture.current = started;
      draw(started);
    },

    extend: (event) => {
      const active = gesture.current;
      if (active?.pointerId !== event.pointerId) return;

      if (active.kind === 'erase') {
        eraseAlong(event);
        return;
      }

      if (active.kind === 'shape') {
        const boardPoint = toBoardPoint({ x: event.clientX, y: event.clientY });
        if (boardPoint === null) return;
        active.to = snap(boardPoint);
        drawShape(active);
        return;
      }

      active.points.push(...samplesFrom(event, active.stabiliser, active.pressureFrom));
      draw(active);
    },

    finish: () => {
      const active = gesture.current;
      gesture.current = null;
      path.current?.removeAttribute('d');

      if (active === null || active.kind === 'erase') return;

      if (active.kind === 'shape') {
        const span = Math.abs(active.to.x - active.from.x) + Math.abs(active.to.y - active.from.y);
        if (span >= SHAPE_MIN_SPAN) onCommitShape(active);
        return;
      }

      if (active.points.length === 0) return;
      const last = active.stabiliser.finish();
      if (last !== null) active.points.push(last.x, last.y, last.pressure);
      onCommit(active, scale);
    },

    cancel: () => {
      gesture.current = null;
      path.current?.removeAttribute('d');
    },
  };
};
