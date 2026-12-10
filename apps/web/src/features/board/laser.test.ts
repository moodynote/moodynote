import { describe, expect, it, vi } from 'vitest';
import {
  LASER_MAX_POINTS,
  LASER_TAIL_MS,
  createTrails,
  fadedTrails,
  hearTrails,
  laserOf,
  laserWire,
  lifeAt,
  litPoints,
  ownTrailKey,
  taperOf,
  type Heard,
  type Trail,
} from './laser';

const NOTHING_HEARD: Heard = { trails: new Map(), lastSeqByClient: new Map() };

const laserState = (stroke: number, seq: number, points: [number, number, number][]) => ({
  laser: { stroke, seq, points },
});

describe('how much life a piece of the trail has left', () => {
  it('is whole when drawn, half half a tail later, and none after a tail', () => {
    expect(lifeAt(1_000, 1_000)).toBe(1);
    expect(lifeAt(1_000, 1_000 + LASER_TAIL_MS / 2)).toBeCloseTo(0.5);
    expect(lifeAt(1_000, 1_000 + LASER_TAIL_MS)).toBe(0);
    expect(lifeAt(1_000, 1_000 + LASER_TAIL_MS * 3)).toBe(0);
  });
});

describe('how wide a trail is along its length', () => {
  const now = 10_000;
  const POINT_INTERVAL_MS = 20;
  const sweep = (count: number, spacing: number) =>
    Array.from({ length: count }, (_, index) => ({
      x: index * spacing,
      y: 0,
      at: now - (count - 1 - index) * POINT_INTERVAL_MS,
    }));

  it('is whole at a fresh head, and nothing where a point has lived out its time', () => {
    const widths = taperOf(
      [
        { x: 0, y: 0, at: now - LASER_TAIL_MS },
        { x: 1, y: 0, at: now },
      ],
      now,
    );

    expect(widths).toEqual([0, 1]);
  });

  it('keeps nearly all its width for most of its life', () => {
    const [width] = taperOf([{ x: 0, y: 0, at: now - LASER_TAIL_MS / 2 }], now);

    expect(width).toBeCloseTo(0.9375);
  });

  it('narrows to nothing what was drawn a tail before the head', () => {
    const widths = taperOf(sweep(40, 10), now);
    const ageOf = (index: number) => (39 - index) * POINT_INTERVAL_MS;

    expect(widths.at(-1)).toBe(1);
    expect(widths[39 - LASER_TAIL_MS / 40]).toBeCloseTo(0.9375);
    for (const [index, width] of widths.entries()) {
      if (ageOf(index) >= LASER_TAIL_MS) expect(width).toBe(0);
    }
  });

  it('runs back into a hand that has stopped, and is gone a tail later', () => {
    const stopped = sweep(40, 10);
    const later = now + LASER_TAIL_MS / 2;
    const widths = taperOf(stopped, later);

    expect(widths.at(-1)).toBeCloseTo(0.9375);
    for (const [index, width] of widths.entries()) {
      if ((39 - index) * POINT_INTERVAL_MS >= LASER_TAIL_MS / 2) expect(width).toBe(0);
    }
    expect(taperOf(stopped, now + LASER_TAIL_MS)).toEqual(stopped.map(() => 0));
  });

  it('carries on from what is left when a hand that paused sets off again', () => {
    const stopped = sweep(40, 10);

    for (const pause of [LASER_TAIL_MS / 4, LASER_TAIL_MS / 2, LASER_TAIL_MS * 2]) {
      const resumed = now + pause;
      const before = taperOf(litPoints(stopped, resumed), resumed);
      const after = taperOf(
        litPoints([...stopped, { x: 999, y: 0, at: resumed }], resumed),
        resumed,
      );

      expect(after.slice(0, -1)).toEqual(before);
      expect(after.at(-1)).toBe(1);
    }
  });

  it('is as long in time for a fast sweep as for a slow one, however far each went', () => {
    expect(taperOf(sweep(40, 40), now)).toEqual(taperOf(sweep(40, 2), now));
  });

  it('never widens from the head towards the tail', () => {
    const points = Array.from({ length: 40 }, (_, index) => ({
      x: Math.sin(index) * 30,
      y: index * 3,
      at: now - (39 - index) * POINT_INTERVAL_MS,
    }));

    const widths = taperOf(points, now);

    for (const [index, width] of widths.slice(1).entries()) {
      expect(widths[index]).toBeLessThanOrEqual(width);
    }
  });
});

describe('the points of a trail still lit', () => {
  it('leave out what was drawn a tail ago or more', () => {
    const lit = litPoints(
      [
        { x: 0, y: 0, at: 1_000 },
        { x: 5, y: 0, at: 1_000 + LASER_TAIL_MS - 1 },
        { x: 9, y: 0, at: 1_000 + LASER_TAIL_MS },
      ],
      1_000 + LASER_TAIL_MS,
    );

    expect(lit.map((point) => point.x)).toEqual([5, 9]);
  });

  it('are none once the head itself has gone out', () => {
    expect(litPoints([{ x: 0, y: 0, at: 0 }], LASER_TAIL_MS)).toEqual([]);
  });
});

describe('a trail as it is sent', () => {
  it('carries only what is still lit, each point with its age, to a tenth of a board unit', () => {
    const wire = laserWire(
      3,
      7,
      [
        { x: 1, y: 1, at: 0 },
        { x: 10.04, y: 20.06, at: 5_200 },
        { x: 11, y: 21, at: 5_400 },
      ],
      5_500,
    );

    expect(wire).toEqual({
      stroke: 3,
      seq: 7,
      points: [
        [10, 20.1, 300],
        [11, 21, 100],
      ],
    });
  });

  it('keeps the newest points when there are more than it carries', () => {
    const points = Array.from({ length: LASER_MAX_POINTS + 30 }, (_, index) => ({
      x: index,
      y: 0,
      at: 1_000 + index,
    }));

    const wire = laserWire(1, 1, points, 1_200);

    expect(wire.points).toHaveLength(LASER_MAX_POINTS);
    expect(wire.points[0]?.[0]).toBe(30);
    expect(wire.points.at(-1)?.[0]).toBe(LASER_MAX_POINTS + 29);
  });
});

describe('a trail as it is read off the wire', () => {
  it('reads the press, the sending and the points', () => {
    expect(laserOf(laserState(2, 5, [[1, 2, 30]]))).toEqual({
      stroke: 2,
      seq: 5,
      points: [[1, 2, 30]],
    });
  });

  it('is nothing when the field is missing, null, or not a trail', () => {
    expect(laserOf({})).toBeNull();
    expect(laserOf({ laser: null })).toBeNull();
    expect(laserOf({ laser: { stroke: '2', seq: 1, points: [] } })).toBeNull();
    expect(laserOf({ laser: { stroke: 2, seq: 1, points: 'M0 0' } })).toBeNull();
    expect(laserOf('nonsense')).toBeNull();
  });

  it('drops a point that is not three finite numbers, or is from the future', () => {
    const wire = laserOf({
      laser: {
        stroke: 1,
        seq: 1,
        points: [
          [1, 1, 10],
          ['2', 2, 10],
          [3, Number.NaN, 10],
          [4, 4, -5],
          [5, 5],
          null,
          [6, 6, 0],
        ],
      },
    });

    expect(wire?.points).toEqual([
      [1, 1, 10],
      [6, 6, 0],
    ]);
  });

  it('reads no more than the newest points a trail carries', () => {
    const points = Array.from({ length: LASER_MAX_POINTS * 3 }, (_, index) => [index, 0, 0]);

    const wire = laserOf({ laser: { stroke: 1, seq: 1, points } });

    expect(wire?.points).toHaveLength(LASER_MAX_POINTS);
    expect(wire?.points[0]?.[0]).toBe(LASER_MAX_POINTS * 2);
  });
});

describe('what this screen hears of the other trails', () => {
  it('places each point on its own clock, by its age, and leaves this client out', () => {
    const heard = hearTrails(
      NOTHING_HEARD,
      new Map<number, unknown>([
        [
          1,
          laserState(4, 1, [
            [10, 10, 300],
            [20, 20, 0],
          ]),
        ],
        [2, laserState(1, 1, [[99, 99, 0]])],
      ]),
      2,
      10_000,
    );

    expect([...heard.trails.keys()]).toEqual(['1:4']);
    expect(heard.trails.get('1:4')).toEqual({
      client: 1,
      points: [
        { x: 10, y: 10, at: 9_700 },
        { x: 20, y: 20, at: 10_000 },
      ],
    });
  });

  it('takes a sending once: a state heard again does not light a trail that has faded', () => {
    const states = new Map<number, unknown>([[1, laserState(1, 8, [[10, 10, 0]])]]);
    const first = hearTrails(NOTHING_HEARD, states, 2, 1_000);
    const faded = { ...first, trails: fadedTrails(first.trails, 1_000 + LASER_TAIL_MS) };

    const again = hearTrails(faded, states, 2, 5_000);

    expect(again.trails.size).toBe(0);
  });

  it('replaces what it knew of a press with each new sending, and lets an earlier press fade', () => {
    const firstSending = hearTrails(
      NOTHING_HEARD,
      new Map([[1, laserState(1, 1, [[0, 0, 0]])]]),
      2,
      1_000,
    );
    const secondSending = hearTrails(
      firstSending,
      new Map([
        [
          1,
          laserState(1, 2, [
            [0, 0, 100],
            [5, 5, 0],
          ]),
        ],
      ]),
      2,
      1_100,
    );
    const newPress = hearTrails(
      secondSending,
      new Map([[1, laserState(2, 3, [[50, 50, 0]])]]),
      2,
      1_200,
    );

    expect(secondSending.trails.get('1:1')?.points).toHaveLength(2);
    expect([...newPress.trails.keys()]).toEqual(['1:1', '1:2']);
  });

  it("keeps this screen's own trails while it listens to the others", () => {
    const own: Trail = { client: null, points: [{ x: 1, y: 1, at: 1_000 }] };
    const heard = hearTrails(
      { trails: new Map([[ownTrailKey(1), own]]), lastSeqByClient: new Map() },
      new Map([[1, laserState(1, 1, [[0, 0, 0]])]]),
      2,
      1_000,
    );

    expect(heard.trails.get(ownTrailKey(1))).toBe(own);
  });
});

describe('a trail fading', () => {
  it('loses the points that have gone out, and goes once none is left', () => {
    const trails = new Map<string, Trail>([
      [
        'a',
        {
          client: 1,
          points: [
            { x: 0, y: 0, at: 0 },
            { x: 1, y: 1, at: 800 },
          ],
        },
      ],
      ['b', { client: 2, points: [{ x: 0, y: 0, at: 100 }] }],
    ]);

    const lit = fadedTrails(trails, 1_000);

    expect([...lit.keys()]).toEqual(['a']);
    expect(lit.get('a')?.points).toEqual([{ x: 1, y: 1, at: 800 }]);
  });
});

describe('the trails a screen keeps', () => {
  it('says so when its own trail is drawn, and when another arrives, not for a repeat', () => {
    const trails = createTrails();
    const listener = vi.fn();
    trails.subscribe(listener);

    trails.draw(1, [{ x: 0, y: 0, at: 1_000 }]);
    const states = new Map([[1, laserState(1, 1, [[0, 0, 0]])]]);
    trails.hear(states, 2, 1_000);
    trails.hear(states, 2, 1_050);

    expect(listener).toHaveBeenCalledTimes(2);
    expect([...trails.read().keys()]).toEqual([ownTrailKey(1), '1:1']);
  });

  it('answers whether anything is still lit as it fades', () => {
    const trails = createTrails();
    trails.draw(1, [{ x: 0, y: 0, at: 1_000 }]);

    expect(trails.fade(1_000 + LASER_TAIL_MS / 2)).toBe(true);
    expect(trails.fade(1_000 + LASER_TAIL_MS)).toBe(false);
    expect(trails.read().size).toBe(0);
  });
});
