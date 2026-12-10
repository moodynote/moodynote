import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import {
  LASER_TAIL_MS,
  laserWire,
  litPoints,
  type LaserWire,
  type TrailPoint,
  type Trails,
} from '../laser';
import type { Point } from './geometry';

const LASER_STEP_PX = 2;

const LASER_STEP_MS = 8;

const STEADYING = 0.4;

type Pointing = {
  pointerId: number;
  stroke: number;
  points: readonly TrailPoint[];
  steadyPoint: Point;
};

export type HandMove = { at: Point | null; time: number };

export const takeMoves = (
  pointing: { points: readonly TrailPoint[]; steadyPoint: Point },
  moves: readonly HandMove[],
  scale: number,
  now: number,
): { points: readonly TrailPoint[]; steadyPoint: Point } => {
  let { points, steadyPoint } = pointing;
  for (const move of moves) {
    if (move.at === null) continue;
    steadyPoint = {
      x: steadyPoint.x + (move.at.x - steadyPoint.x) * (1 - STEADYING),
      y: steadyPoint.y + (move.at.y - steadyPoint.y) * (1 - STEADYING),
    };
    const pointTime = Math.min(move.time, now);
    const last = points.at(-1);
    if (last === undefined) {
      points = [{ ...steadyPoint, at: pointTime }];
      continue;
    }
    if (Math.hypot(steadyPoint.x - last.x, steadyPoint.y - last.y) * scale < LASER_STEP_PX)
      continue;
    points =
      pointTime - last.at < LASER_STEP_MS && points.length > 1
        ? [...points.slice(0, -1), { ...steadyPoint, at: last.at }]
        : [...points, { ...steadyPoint, at: pointTime }];
  }
  return {
    points: points === pointing.points ? points : litPoints(points, now),
    steadyPoint,
  };
};

export type LaserGestures = {
  isActive: () => boolean;
  start: (event: ReactPointerEvent) => void;
  extend: (event: ReactPointerEvent) => void;
  finish: () => void;
  cancel: () => void;
};

export const useLaser = ({
  trails,
  scale,
  toBoardPoint,
  publish,
}: {
  trails: Trails;
  scale: number;
  // Null when the point is off the canvas.
  toBoardPoint: (point: Point) => Point | null;
  publish: (laser: LaserWire | null) => void;
}): LaserGestures => {
  const gesture = useRef<Pointing | null>(null);
  const strokeCount = useRef(0);
  const sendCount = useRef(0);
  const restTimer = useRef<number | null>(null);

  const stopResting = () => {
    if (restTimer.current !== null) window.clearTimeout(restTimer.current);
    restTimer.current = null;
  };

  useEffect(
    () => () => {
      if (restTimer.current !== null) window.clearTimeout(restTimer.current);
    },
    [],
  );

  const send = (pointing: Pointing, now: number) => {
    sendCount.current += 1;
    publish(laserWire(pointing.stroke, sendCount.current, pointing.points, now));
    stopResting();
    restTimer.current = window.setTimeout(() => {
      restTimer.current = null;
      publish(null);
    }, LASER_TAIL_MS);
  };

  const end = () => {
    if (gesture.current === null) return;
    gesture.current = null;
    stopResting();
    publish(null);
  };

  return {
    isActive: () => gesture.current !== null,

    start: (event) => {
      const boardPoint = toBoardPoint({ x: event.clientX, y: event.clientY });
      if (boardPoint === null) return;
      const now = performance.now();
      strokeCount.current += 1;
      const started: Pointing = {
        pointerId: event.pointerId,
        stroke: strokeCount.current,
        points: [{ ...boardPoint, at: now }],
        steadyPoint: boardPoint,
      };
      gesture.current = started;
      trails.draw(started.stroke, started.points);
      send(started, now);
    },

    extend: (event) => {
      const pointing = gesture.current;
      if (pointing?.pointerId !== event.pointerId) return;
      const now = performance.now();
      const coalesced = event.nativeEvent.getCoalescedEvents?.() ?? [];
      const moves = (coalesced.length > 0 ? coalesced : [event.nativeEvent]).map((move) => ({
        at: toBoardPoint({ x: move.clientX, y: move.clientY }),
        time: move.timeStamp,
      }));
      const taken = takeMoves(pointing, moves, scale, now);
      pointing.steadyPoint = taken.steadyPoint;
      if (taken.points === pointing.points) return;
      pointing.points = taken.points;
      trails.draw(pointing.stroke, pointing.points);
      send(pointing, now);
    },

    finish: end,
    cancel: end,
  };
};
