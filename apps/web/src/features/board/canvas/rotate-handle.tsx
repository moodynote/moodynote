import { cn } from '@moodynote/ui';
import { useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { Point } from './geometry';
import { degreesOf, settledRotation, steppedRotation } from './rotation';

const KEY_DEGREES: Readonly<Record<string, number>> = {
  ArrowRight: 1,
  ArrowUp: 1,
  ArrowLeft: -1,
  ArrowDown: -1,
};
const SHIFT_KEY_FACTOR = 15;

export const RotateHandle = ({
  rotation,
  centreOnScreen,
  onHold,
  onRelease,
  onRotate,
}: {
  rotation: number;
  centreOnScreen: () => Point | null;
  onHold: () => void;
  onRelease: () => void;
  onRotate: (rotation: number) => void;
}) => {
  const { t } = useTranslation();
  const [rotating, setRotating] = useState(false);

  const rotate = (event: ReactPointerEvent) => {
    event.stopPropagation();
    const centre = centreOnScreen();
    if (event.button !== 0 || centre === null) return;

    const { pointerId } = event;
    const angleOf = (at: { clientX: number; clientY: number }) =>
      Math.atan2(at.clientY - centre.y, at.clientX - centre.x);
    const grip = angleOf(event) - rotation;
    let shown = rotation;
    event.currentTarget.setPointerCapture(pointerId);
    setRotating(true);
    onHold();

    const onMove = (move: PointerEvent) => {
      if (move.pointerId !== pointerId) return;
      const next = settledRotation(angleOf(move) - grip, move.shiftKey);
      if (next === shown) return;
      shown = next;
      onRotate(next);
    };
    const onEnd = (end: PointerEvent) => {
      if (end.pointerId !== pointerId) return;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
      setRotating(false);
      onRelease();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const degrees = KEY_DEGREES[event.key];
    if (event.key === 'Home') onRotate(0);
    else if (degrees === undefined || event.ctrlKey || event.metaKey) return;
    else onRotate(steppedRotation(rotation, degrees * (event.shiftKey ? SHIFT_KEY_FACTOR : 1)));
    event.preventDefault();
    event.stopPropagation();
  };

  const degrees = degreesOf(rotation);

  return (
    <button
      aria-label={t('canvas.rotate')}
      aria-valuemax={180}
      aria-valuemin={-180}
      aria-valuenow={degrees}
      className={cn(
        'pointer-events-auto absolute -bottom-4 -left-4 grid size-5 place-items-center rounded-full',
        'border-2 border-canvas bg-accent text-accent-foreground shadow-resting',
        "before:absolute before:-inset-1.5 before:rounded-full before:content-['']",
        rotating ? 'cursor-grabbing' : 'cursor-grab',
      )}
      data-handle
      onDoubleClick={() => onRotate(0)}
      onKeyDown={onKeyDown}
      onPointerDown={rotate}
      role="slider"
      title={t('canvas.rotate')}
      type="button"
    >
      <svg
        aria-hidden
        className="size-3"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={2.5}
        viewBox="0 0 24 24"
      >
        <path d="M20 12a8 8 0 1 1-2.6-5.9" />
        <path d="M20 3v5h-5" />
      </svg>
      {rotating && (
        <span
          className="pointer-events-none absolute rounded-full bg-ink px-1.5 text-[11px] leading-5 font-medium tabular-nums text-ink-foreground"
          style={{ rotate: `${-rotation}rad`, translate: '-28px 20px' }}
        >
          {degrees}°
        </span>
      )}
    </button>
  );
};
