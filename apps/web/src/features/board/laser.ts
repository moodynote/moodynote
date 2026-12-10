import { useEffect } from 'react';
import type { Awareness } from 'y-protocols/awareness';

export const LASER_FIELD = 'laser';

export const LASER_TAIL_MS = 400;

export const LASER_MAX_POINTS = 120;

export type TrailPoint = { x: number; y: number; at: number };

// A null client is this screen's own trail.
export type Trail = { client: number | null; points: readonly TrailPoint[] };

// Points travel as [x, y, age in ms]: ages, because two clients' clocks do not agree.
export type LaserWire = {
  stroke: number;
  seq: number;
  points: (readonly [number, number, number])[];
};

export const lifeAt = (at: number, now: number): number =>
  Math.min(1, Math.max(0, 1 - (now - at) / LASER_TAIL_MS));

const easeOut = (value: number): number => 1 - (1 - value) ** 4;

export const taperOf = (points: readonly TrailPoint[], now: number): number[] =>
  points.map((point) => easeOut(lifeAt(point.at, now)));

export const litPoints = (points: readonly TrailPoint[], now: number): readonly TrailPoint[] => {
  const lit = points.filter((point) => now - point.at < LASER_TAIL_MS);
  return lit.length > LASER_MAX_POINTS ? lit.slice(-LASER_MAX_POINTS) : lit;
};

const roundToTenth = (value: number): number => Math.round(value * 10) / 10;

export const laserWire = (
  stroke: number,
  seq: number,
  points: readonly TrailPoint[],
  now: number,
): LaserWire => ({
  stroke,
  seq,
  points: litPoints(points, now).map(
    (point) =>
      [
        roundToTenth(point.x),
        roundToTenth(point.y),
        Math.max(0, Math.round(now - point.at)),
      ] as const,
  ),
});

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const asRecord = (value: unknown): Record<string, unknown> | null =>
  typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;

// Read defensively: it comes from another client and is drawn into an SVG.
export const laserOf = (state: unknown): LaserWire | null => {
  const laser = asRecord(asRecord(state)?.[LASER_FIELD]);
  if (laser === null) return null;
  const { stroke, seq, points } = laser;
  if (!isFiniteNumber(stroke) || !isFiniteNumber(seq) || !Array.isArray(points)) return null;
  const validPoints: (readonly [number, number, number])[] = [];
  for (const point of points.slice(-LASER_MAX_POINTS)) {
    if (!Array.isArray(point)) continue;
    const [x, y, age] = point as unknown[];
    if (isFiniteNumber(x) && isFiniteNumber(y) && isFiniteNumber(age) && age >= 0)
      validPoints.push([x, y, age]);
  }
  return { stroke, seq, points: validPoints };
};

export type Heard = {
  trails: ReadonlyMap<string, Trail>;
  lastSeqByClient: ReadonlyMap<number, number>;
};

export const ownTrailKey = (stroke: number): string => `own:${String(stroke)}`;

// Awareness heartbeats resend the whole state, so a sending already heard is skipped.
export const hearTrails = (
  heard: Heard,
  states: ReadonlyMap<number, unknown>,
  localClientId: number,
  now: number,
): Heard => {
  const trails = new Map(heard.trails);
  const lastSeqByClient = new Map<number, number>();
  for (const [client, state] of states) {
    if (client === localClientId) continue;
    const wire = laserOf(state);
    if (wire === null) continue;
    lastSeqByClient.set(client, wire.seq);
    if (heard.lastSeqByClient.get(client) === wire.seq) continue;
    trails.set(`${String(client)}:${String(wire.stroke)}`, {
      client,
      points: wire.points.map(([x, y, age]) => ({ x, y, at: now - age })),
    });
  }
  return { trails, lastSeqByClient };
};

export const fadedTrails = (
  trails: ReadonlyMap<string, Trail>,
  now: number,
): ReadonlyMap<string, Trail> => {
  const lit = new Map<string, Trail>();
  for (const [key, trail] of trails) {
    const points = litPoints(trail.points, now);
    if (points.length > 0) lit.set(key, points === trail.points ? trail : { ...trail, points });
  }
  return lit;
};

// Kept outside React state: trails change on every frame while anyone points.
export type Trails = {
  read: () => ReadonlyMap<string, Trail>;
  draw: (stroke: number, points: readonly TrailPoint[]) => void;
  hear: (states: ReadonlyMap<number, unknown>, localClientId: number, now: number) => void;
  fade: (now: number) => boolean;
  subscribe: (listener: () => void) => () => void;
};

export const createTrails = (): Trails => {
  let heard: Heard = { trails: new Map(), lastSeqByClient: new Map() };
  const listeners = new Set<() => void>();
  const notifyListeners = () => {
    for (const listener of listeners) listener();
  };

  return {
    read: () => heard.trails,
    draw: (stroke, points) => {
      heard = {
        ...heard,
        trails: new Map(heard.trails).set(ownTrailKey(stroke), { client: null, points }),
      };
      notifyListeners();
    },
    hear: (states, localClientId, now) => {
      const next = hearTrails(heard, states, localClientId, now);
      const hasNewTrail = [...next.trails].some(([key, trail]) => heard.trails.get(key) !== trail);
      heard = next;
      if (hasNewTrail) notifyListeners();
    },
    fade: (now) => {
      heard = { ...heard, trails: fadedTrails(heard.trails, now) };
      return heard.trails.size > 0;
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
};

export const useHeardTrails = (awareness: Awareness | null, trails: Trails): void => {
  useEffect(() => {
    if (awareness === null) return undefined;
    const hear = () => trails.hear(awareness.getStates(), awareness.clientID, performance.now());
    hear();
    awareness.on('change', hear);
    return () => awareness.off('change', hear);
  }, [awareness, trails]);
};
