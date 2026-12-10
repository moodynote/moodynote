import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
} from 'react';
import { panelPlacement, type Bounds, type Size } from './geometry';

type Placement = (
  anchor: Bounds,
  panel: Size,
  surface: Size,
) => { left: number; top: number; onScreen: boolean };

const ZERO_SIZE: Size = { width: 0, height: 0 };

const isSameSize = (a: Size, b: Size): boolean => a.width === b.width && a.height === b.height;

export const usePanelPlacement = (
  anchor: Bounds,
  place: Placement = panelPlacement,
): [RefObject<HTMLDivElement | null>, CSSProperties] => {
  const ref = useRef<HTMLDivElement | null>(null);
  const [panelSize, setPanelSize] = useState<Size>(ZERO_SIZE);
  const [surfaceSize, setSurfaceSize] = useState<Size>(ZERO_SIZE);

  const measure = useCallback(() => {
    const node = ref.current;
    const surfaceElement = node?.offsetParent;
    if (node === null || !(surfaceElement instanceof HTMLElement)) return;

    const measuredPanel = { width: node.offsetWidth, height: node.offsetHeight };
    const measuredSurface = {
      width: surfaceElement.clientWidth,
      height: surfaceElement.clientHeight,
    };

    setPanelSize((current) => (isSameSize(current, measuredPanel) ? current : measuredPanel));
    setSurfaceSize((current) => (isSameSize(current, measuredSurface) ? current : measuredSurface));
  }, []);

  // Before paint, so the panel is never seen where it stood before it was measured.
  useLayoutEffect(measure);

  useEffect(() => {
    const node = ref.current;
    if (node === null || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [measure]);

  const { onScreen, ...position } = place(anchor, panelSize, surfaceSize);

  // Hidden, not unmounted: an unmounted panel has no size to measure.
  return [ref, { ...position, visibility: onScreen ? undefined : 'hidden' }];
};
