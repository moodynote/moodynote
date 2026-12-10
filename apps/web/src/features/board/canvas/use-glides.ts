import { useEffect, useRef, useState } from 'react';
import type { Point } from './geometry';
import { glideAt, glideDone, glideTo, type Glide } from './smooth';

export const useGlides = (): ((key: string, target: Point, active: boolean) => Point) => {
  const glides = useRef(new Map<string, Glide>());
  const [, setFrame] = useState(0);
  const renderTime = useRef(0);
  const askedKeys = useRef(new Set<string>());
  const isAnyGliding = useRef(false);

  renderTime.current = performance.now();
  askedKeys.current = new Set();
  isAnyGliding.current = false;

  useEffect(() => {
    for (const key of glides.current.keys()) {
      if (!askedKeys.current.has(key)) glides.current.delete(key);
    }
    if (!isAnyGliding.current) return undefined;
    const frame = window.requestAnimationFrame(() => setFrame((count) => count + 1));
    return () => window.cancelAnimationFrame(frame);
  });

  return (key, target, active) => {
    const time = renderTime.current;
    const glide = glides.current.get(key);
    if (!active && (glide === undefined || glideDone(glide, time))) {
      glides.current.delete(key);
      return target;
    }
    const next = glideTo(glide, target, time);
    glides.current.set(key, next);
    askedKeys.current.add(key);
    if (!glideDone(next, time)) isAnyGliding.current = true;
    return glideAt(next, time);
  };
};
