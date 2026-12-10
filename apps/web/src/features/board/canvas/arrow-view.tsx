import { cn, inkColor } from '@moodynote/ui';
import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ANCHOR_GAP,
  ARROW_WIDTH,
  DASH_ARRAY,
  arrowMidpoint,
  arrowShape,
  headPath,
  type Arrow,
} from './arrows';
import type { Ends, Point } from './geometry';

// No wider, or the band would reach over the card's border and take the card's presses.
const HIT_WIDTH = ANCHOR_GAP * 2;

export const ArrowBody = ({
  arrow,
  ends,
  x,
  y,
  width,
  height,
  selected = false,
  held = false,
  heldColor = null,
  chosenColor = null,
}: {
  arrow: Arrow;
  ends: Ends;
  x: number;
  y: number;
  width: number;
  height: number;
  selected?: boolean;
  held?: boolean;
  heldColor?: string | null;
  chosenColor?: string | null;
}) => {
  const shape = arrowShape(arrow, ends);
  const paint = inkColor(arrow.color);
  const heads = [
    { end: 'start', d: headPath(arrow.arrowheadStart, shape.start.at, shape.start.angle) },
    { end: 'end', d: headPath(arrow.arrowheadEnd, shape.end.at, shape.end.angle) },
  ].filter((head) => head.d !== '');

  return (
    <svg
      aria-hidden="true"
      className="absolute left-0 top-0 overflow-visible"
      height={height}
      width={width}
    >
      <g transform={`translate(${-x} ${-y})`}>
        {(selected || held || chosenColor !== null) && (
          <g
            data-export-skip
            stroke={
              held && !selected
                ? (heldColor ?? 'var(--color-accent)')
                : selected
                  ? 'var(--color-accent)'
                  : (chosenColor ?? 'var(--color-accent)')
            }
            strokeDasharray={held && !selected ? '6 6' : undefined}
            style={{ pointerEvents: 'none' }}
          >
            <path
              d={shape.d}
              fill="none"
              strokeLinecap="round"
              strokeWidth={ARROW_WIDTH + (selected || held ? 4 : 2)}
            />
            {heads.map((head) => (
              <path
                d={head.d}
                fill="none"
                key={head.end}
                strokeLinejoin="round"
                strokeWidth={selected || held ? 4 : 2}
              />
            ))}
          </g>
        )}
        <path
          d={shape.d}
          fill="none"
          stroke={paint}
          strokeDasharray={DASH_ARRAY[arrow.lineStyle]}
          strokeLinecap="round"
          strokeWidth={ARROW_WIDTH}
          style={{ pointerEvents: 'none' }}
        />
        {heads.map((head) => (
          <path d={head.d} fill={paint} key={head.end} style={{ pointerEvents: 'none' }} />
        ))}

        <path
          // Not none: WebKit hit-tests a none stroke only inside the path's bounding box.
          // Butt caps, because a round cap would reach past the end into the card it points at.
          d={shape.hit}
          fill="none"
          stroke="transparent"
          strokeLinecap="butt"
          strokeLinejoin="round"
          strokeWidth={HIT_WIDTH}
          style={{ pointerEvents: 'stroke' }}
        />
      </g>
    </svg>
  );
};

export const AnchorDot = ({
  at,
  scale,
  grabbable = false,
  pinned = false,
  onPointerDown,
}: {
  at: Point;
  scale: number;
  grabbable?: boolean;
  pinned?: boolean;
  onPointerDown?: (event: ReactPointerEvent<SVGCircleElement>) => void;
}) => (
  <circle
    className={cn(
      'stroke-accent',
      pinned ? 'fill-accent' : 'fill-canvas',
      grabbable ? 'pointer-events-auto cursor-crosshair' : 'pointer-events-none',
    )}
    cx={at.x}
    cy={at.y}
    onPointerDown={onPointerDown}
    r={(grabbable ? 6 : 4.5) / scale}
    strokeWidth={2 / scale}
  />
);

export const ArrowLabel = ({
  arrow,
  ends,
  x,
  y,
  editing,
  onCommit,
  onDone,
}: {
  arrow: Arrow;
  ends: Ends;
  x: number;
  y: number;
  editing: boolean;
  onCommit: (label: string) => void;
  onDone: () => void;
}) => {
  const { t } = useTranslation();
  if (!editing && arrow.label === null) return null;

  const midpoint = arrowMidpoint(arrow, ends);
  const at = { left: midpoint.x - x, top: midpoint.y - y };

  if (editing) {
    return (
      <LabelField
        at={at}
        label={arrow.label}
        onCommit={onCommit}
        onDone={onDone}
        placeholder={t('canvas.labelPlaceholder')}
        title={t('canvas.label')}
      />
    );
  }

  return (
    <span
      className={cn(
        'pointer-events-auto absolute max-w-48 -translate-x-1/2 -translate-y-1/2 cursor-text select-none',
        'rounded-item bg-canvas px-2 py-1 text-center text-sm font-medium leading-snug',
      )}
      style={{ ...at, color: inkColor(arrow.color) }}
    >
      {arrow.label}
    </span>
  );
};

const LabelField = ({
  label,
  at,
  title,
  placeholder,
  onCommit,
  onDone,
}: {
  label: string | null;
  at: { left: number; top: number };
  title: string;
  placeholder: string;
  onCommit: (label: string) => void;
  onDone: () => void;
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const hasCommittedRef = useRef(false);
  const onCommitRef = useRef(onCommit);
  onCommitRef.current = onCommit;

  // A field removed while focused gets no blur, so the cleanup writes what was typed.
  useEffect(() => {
    const input = inputRef.current;
    return () => {
      if (!hasCommittedRef.current && input !== null) onCommitRef.current(input.value);
    };
  }, []);

  const leave = (value: string) => {
    if (hasCommittedRef.current) return;
    hasCommittedRef.current = true;
    onCommit(value);
    onDone();
  };

  return (
    <input
      aria-label={title}
      autoFocus
      className={cn(
        'pointer-events-auto absolute w-48 -translate-x-1/2 -translate-y-1/2 rounded-control border',
        'border-accent bg-surface px-2.5 py-1.5 text-center text-sm text-foreground shadow-resting',
        'outline-none placeholder:text-foreground-muted',
      )}
      defaultValue={label ?? ''}
      onBlur={(event) => leave(event.currentTarget.value)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') leave(event.currentTarget.value);
        if (event.key === 'Escape') {
          event.stopPropagation();
          leave(label ?? '');
        }
      }}
      onPointerDown={(event) => event.stopPropagation()}
      placeholder={placeholder}
      ref={inputRef}
      style={at}
    />
  );
};
