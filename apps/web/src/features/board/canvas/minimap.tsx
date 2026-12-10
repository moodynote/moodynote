import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import { useTranslation } from 'react-i18next';
import type { CanvasElement } from './elements';
import type { Point, Rect, Viewport } from './geometry';
import { MiniatureCards, areaOf, mapOnto } from './miniature';

export const MINIMAP_SIZE = { width: 208, height: 144 } as const;

const useSize = (
  surface: RefObject<HTMLElement | null>,
): { width: number; height: number } | null => {
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  useEffect(() => {
    const element = surface.current;
    if (element === null) return undefined;
    const observer = new ResizeObserver(([entry]) => {
      if (entry !== undefined) {
        setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [surface]);
  return size;
};

export const Minimap = ({
  elements,
  viewport,
  surface,
  onCentre,
  onPanBy,
}: {
  elements: readonly CanvasElement[];
  viewport: Viewport;
  surface: RefObject<HTMLElement | null>;
  onCentre: (point: Point) => void;
  onPanBy: (dx: number, dy: number) => void;
}) => {
  const { t } = useTranslation();
  const size = useSize(surface);
  const viewDrag = useRef<{ pointerId: number; x: number; y: number; world: Rect } | null>(null);
  const [, setDragging] = useState(false);

  const view: Rect | null =
    size === null
      ? null
      : {
          x: -viewport.x / viewport.scale,
          y: -viewport.y / viewport.scale,
          width: size.width / viewport.scale,
          height: size.height / viewport.scale,
        };
  // The map's scale holds still during a drag, or the map would move under the pointer.
  const world = viewDrag.current?.world ?? (view === null ? null : areaOf(elements, view));
  if (view === null || world === null) return null;

  const { scale, offsetX, offsetY, onMap } = mapOnto(world, MINIMAP_SIZE);
  const viewOnMap = onMap(view);

  const onPointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) return;
    const box = event.currentTarget.getBoundingClientRect();
    const point = { x: event.clientX - box.left, y: event.clientY - box.top };
    const isOnView =
      point.x >= viewOnMap.x &&
      point.x <= viewOnMap.x + viewOnMap.width &&
      point.y >= viewOnMap.y &&
      point.y <= viewOnMap.y + viewOnMap.height;

    if (!isOnView) {
      onCentre({ x: (point.x - offsetX) / scale, y: (point.y - offsetY) / scale });
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    viewDrag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, world };
    setDragging(true);
  };

  const onPointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    const drag = viewDrag.current;
    if (drag?.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    drag.x = event.clientX;
    drag.y = event.clientY;
    onPanBy((-dx / scale) * viewport.scale, (-dy / scale) * viewport.scale);
  };

  const onRelease = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (viewDrag.current?.pointerId !== event.pointerId) return;
    viewDrag.current = null;
    setDragging(false);
  };

  return (
    <div
      aria-label={t('board.minimap')}
      className="pointer-events-auto animate-panel-in overflow-hidden rounded-panel bg-canvas shadow-floating group-data-[state=closed]/presence:animate-panel-out"
      data-minimap
      role="group"
      style={MINIMAP_SIZE}
    >
      <svg
        aria-hidden="true"
        className="block touch-none"
        height={MINIMAP_SIZE.height}
        onPointerCancel={onRelease}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onRelease}
        width={MINIMAP_SIZE.width}
      >
        <MiniatureCards elements={elements} onMap={onMap} />
        <rect
          className={viewDrag.current === null ? 'cursor-grab' : 'cursor-grabbing'}
          data-minimap-view
          fill="var(--color-accent)"
          fillOpacity={0.1}
          height={viewOnMap.height}
          rx={2}
          stroke="var(--color-accent)"
          strokeWidth={1.5}
          width={viewOnMap.width}
          x={viewOnMap.x}
          y={viewOnMap.y}
        />
      </svg>
    </div>
  );
};
