import { laserColor } from '@moodynote/ui';
import { useEffect, useState } from 'react';
import { taperOf, type Trail, type TrailPoint, type Trails } from '../laser';
import type { Hand } from '../presence';
import type { Viewport } from './geometry';
import { outlineOf, smoothPathOf } from './trail-outline';

const HEAD_WIDTH_PX = 5;
const HAIRLINE_PX = 0.3;
const GLOW_PX = 4;

const TrailShape = ({
  points,
  now,
  scale,
  color,
}: {
  points: readonly TrailPoint[];
  now: number;
  scale: number;
  color: string;
}) => {
  const widths = taperOf(points, now);
  const path = smoothPathOf(
    outlineOf(
      points.map((point, index) => {
        const width = HEAD_WIDTH_PX * (widths[index] ?? 0);
        return { x: point.x, y: point.y, r: width < HAIRLINE_PX ? 0 : width / 2 / scale };
      }),
    ),
  );
  return path === '' ? null : <path d={path} style={{ fill: color }} />;
};

export const LaserLayer = ({
  trails,
  hands,
  ownHand,
  viewport,
}: {
  trails: Trails;
  hands: ReadonlyMap<number, Hand>;
  ownHand: { name: string; color: string } | null;
  viewport: Viewport;
}) => {
  const [now, setNow] = useState(() => performance.now());

  useEffect(() => {
    let frame: number | null = null;
    const tick = (time: number) => {
      frame = null;
      const isLit = trails.fade(time);
      setNow(time);
      if (isLit) frame = window.requestAnimationFrame(tick);
    };
    const wake = () => {
      frame ??= window.requestAnimationFrame(tick);
    };
    const unsubscribe = trails.subscribe(wake);
    wake();
    return () => {
      unsubscribe();
      if (frame !== null) window.cancelAnimationFrame(frame);
    };
  }, [trails]);

  const drawnTrails = [...trails.read()].flatMap(([key, trail]: [string, Trail]) => {
    const hand = trail.client === null ? ownHand : (hands.get(trail.client) ?? null);
    return hand === null ? [] : [{ key, trail, hand }];
  });

  return drawnTrails.map(({ key, trail, hand }) => {
    const color = laserColor(hand.color);
    return (
      <svg
        aria-hidden
        className="pointer-events-none absolute inset-0 h-full w-full"
        // Read by the end-to-end tests.
        data-color={hand.color}
        data-laser={hand.name}
        key={key}
        style={{ filter: `drop-shadow(0 0 ${String(GLOW_PX)}px ${color})` }}
      >
        <g transform={`translate(${viewport.x} ${viewport.y}) scale(${viewport.scale})`}>
          <TrailShape color={color} now={now} points={trail.points} scale={viewport.scale} />
        </g>
      </svg>
    );
  });
};
