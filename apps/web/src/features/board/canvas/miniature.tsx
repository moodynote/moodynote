import { paperBackground } from '@moodynote/ui';
import { elementColor, noteVariant, type CanvasElement } from './elements';
import { DEFAULT_FRAME_COLOR, readFrame } from './frames';
import type { Rect } from './geometry';
import { footprint, svgRotation } from './rotation';

const MARGIN = 0.08;

const MIN_VISIBLE_SIZE = 1.5;

const fillOf = (element: CanvasElement): string => {
  if (element.type === 'note') return paperBackground(elementColor(element));
  if (element.type === 'drawing') return 'var(--color-foreground-muted)';
  return 'var(--color-border-strong)';
};

export const MiniatureCards = ({
  elements,
  onMap,
}: {
  elements: readonly CanvasElement[];
  onMap: (rect: Rect) => Rect;
}) => (
  <>
    {elements
      .filter((element) => element.type === 'frame')
      .map((frame) => {
        const color = paperBackground(readFrame(frame)?.color ?? DEFAULT_FRAME_COLOR);
        const box = onMap(frame);
        return (
          <rect
            fill={color}
            fillOpacity={0.5}
            height={box.height}
            key={frame.id}
            rx={2}
            stroke={color}
            width={box.width}
            x={box.x}
            y={box.y}
          />
        );
      })}
    {elements
      .filter((element) => element.type !== 'frame' && element.type !== 'arrow')
      .map((element) => {
        const box = onMap(element);
        return (
          <rect
            fill={fillOf(element)}
            fillOpacity={element.type === 'drawing' ? 0.35 : 1}
            height={box.height}
            key={element.id}
            rx={element.type === 'note' && noteVariant(element) === 'sticky' ? 0.5 : 1}
            stroke="var(--color-border-strong)"
            strokeWidth={0.5}
            transform={
              element.rotation === 0
                ? undefined
                : svgRotation({ ...box, rotation: element.rotation })
            }
            width={box.width}
            x={box.x}
            y={box.y}
          />
        );
      })}
  </>
);

export const areaOf = (
  elements: readonly CanvasElement[],
  extraRect: Rect | null = null,
): Rect | null => {
  let left = extraRect?.x ?? Infinity;
  let top = extraRect?.y ?? Infinity;
  let right = extraRect === null ? -Infinity : extraRect.x + extraRect.width;
  let bottom = extraRect === null ? -Infinity : extraRect.y + extraRect.height;
  for (const element of elements) {
    if (element.type === 'arrow') continue;
    const box = footprint(element);
    left = Math.min(left, box.x);
    top = Math.min(top, box.y);
    right = Math.max(right, box.x + box.width);
    bottom = Math.max(bottom, box.y + box.height);
  }
  if (left === Infinity) return null;

  const pad = Math.max(right - left, bottom - top) * MARGIN;
  return {
    x: left - pad,
    y: top - pad,
    width: right - left + pad * 2,
    height: bottom - top + pad * 2,
  };
};

export const mapOnto = (
  area: Rect,
  size: { width: number; height: number },
): { scale: number; offsetX: number; offsetY: number; onMap: (rect: Rect) => Rect } => {
  const scale = Math.min(size.width / area.width, size.height / area.height);
  const offsetX = (size.width - area.width * scale) / 2 - area.x * scale;
  const offsetY = (size.height - area.height * scale) / 2 - area.y * scale;
  return {
    scale,
    offsetX,
    offsetY,
    onMap: (rect) => ({
      x: rect.x * scale + offsetX,
      y: rect.y * scale + offsetY,
      width: Math.max(rect.width * scale, MIN_VISIBLE_SIZE),
      height: Math.max(rect.height * scale, MIN_VISIBLE_SIZE),
    }),
  };
};

export const Miniature = ({
  elements,
  width,
  height,
}: {
  elements: readonly CanvasElement[];
  width: number;
  height: number;
}) => {
  const area = areaOf(elements);
  if (area === null) return null;

  return (
    <svg aria-hidden="true" className="block" height={height} width={width}>
      <MiniatureCards elements={elements} onMap={mapOnto(area, { width, height }).onMap} />
    </svg>
  );
};
