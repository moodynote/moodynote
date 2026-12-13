import { DEFAULT_NOTE_COLOR, cn, paperBackground } from '@moodynote/ui';
import { useEffect, useRef, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { NoteFold } from '../../../shell/note-fold';
import { IMAGE_MAX_SIDE, LINK_HEIGHT, LINK_WIDTH, NOTE_HEIGHT, NOTE_WIDTH } from './elements';
import { FRAME_HEIGHT, FRAME_WIDTH } from './frames';
import type { Point, Size, Viewport } from './geometry';
import { CONTAINER_SIZE, FILE_SIZE } from './sizing';
import { StampView } from './stamp-view';
import { stampSize, type Stamp } from './stickers';
import { DEFAULT_SWATCH_COLOR, swatchLayout } from './swatches';

export type PlacementKind = 'note' | 'board' | 'link' | 'frame' | 'image' | 'file' | 'swatch';

export type FileChoiceKind = Extract<PlacementKind, 'image' | 'file'>;

export const PLACEMENT_SIZE: Record<PlacementKind, Size> = {
  note: { width: NOTE_WIDTH, height: NOTE_HEIGHT },
  board: CONTAINER_SIZE,
  link: { width: LINK_WIDTH, height: LINK_HEIGHT },
  frame: { width: FRAME_WIDTH, height: FRAME_HEIGHT },
  image: { width: IMAGE_MAX_SIDE, height: IMAGE_MAX_SIDE },
  file: FILE_SIZE,
  swatch: swatchLayout(1),
};

const LABELS: Record<PlacementKind, string | null> = {
  note: null,
  board: 'board.card',
  link: 'link.card',
  frame: 'frame.card',
  image: 'tile.image',
  file: 'tile.file',
  swatch: null,
};

export const PlacementGhost = ({
  kind,
  point,
  scale,
  isOverCanvas,
}: {
  kind: PlacementKind;
  point: Point;
  scale: number;
  isOverCanvas: boolean;
}) => {
  const { t } = useTranslation();
  const isNote = kind === 'note';
  const isSwatch = kind === 'swatch';
  const width = PLACEMENT_SIZE[kind].width * scale;
  const height = PLACEMENT_SIZE[kind].height * scale;
  const label = LABELS[kind];

  return (
    <div
      aria-hidden
      className={cn(
        'pointer-events-none fixed z-[var(--z-overlay)] rounded-card border shadow-floating transition-opacity',
        isNote && 'rounded-br-none',
        isSwatch && 'overflow-hidden',
        isOverCanvas ? 'opacity-90' : 'opacity-30',
      )}
      data-placing={kind}
      style={{
        background: isNote ? paperBackground(DEFAULT_NOTE_COLOR) : 'var(--color-surface)',
        borderColor: isNote ? 'transparent' : 'var(--color-border)',
        height,
        left: point.x - width / 2,
        top: point.y - height / 2,
        width,
      }}
    >
      {label !== null && (
        <span className="flex h-full items-center justify-center text-xs font-semibold text-foreground-muted">
          {t(label)}
        </span>
      )}
      {isSwatch && (
        <div
          className="absolute left-0 top-0 flex origin-top-left flex-col"
          style={{ ...PLACEMENT_SIZE.swatch, transform: `scale(${String(scale)})` }}
        >
          <div className="grow" style={{ background: DEFAULT_SWATCH_COLOR }} />
          <span className="px-1 py-2.5 text-center font-mono text-[11px] uppercase tabular-nums text-foreground-muted">
            {DEFAULT_SWATCH_COLOR}
          </span>
        </div>
      )}
      {isNote && <NoteFold />}
    </div>
  );
};

/** The seed is the id the sticker will have, so the stamp in the hand is the one that lands. */
export const StampGhost = ({
  stamp,
  seed,
  point,
  scale,
  isOverCanvas,
}: {
  stamp: Stamp;
  seed: string;
  point: Point;
  scale: number;
  isOverCanvas: boolean;
}) => {
  const { width, height } = stampSize(stamp);

  return (
    <div
      aria-hidden
      className={cn(
        'pointer-events-none fixed z-[var(--z-overlay)] transition-opacity',
        !isOverCanvas && 'opacity-30',
      )}
      data-placing="sticker"
      style={{ left: point.x - (width * scale) / 2, top: point.y - (height * scale) / 2 }}
    >
      <StampView height={height * scale} seed={seed} stamp={stamp} />
    </div>
  );
};

const CHOOSE_FILE_LABELS: Record<FileChoiceKind, string> = {
  image: 'board.chooseImage',
  file: 'board.chooseFile',
};

const LABEL_FONT_SIZE = 14;
const MIN_LABEL_FONT_SIZE = 12;

// A button: browsers open a file window only shortly after a press, and a slow drag outlasts that.
export const UnchosenPlacement = ({
  kind,
  at,
  viewport,
  input,
  disabled,
  onLeave,
}: {
  kind: FileChoiceKind;
  at: Point;
  viewport: Viewport;
  input: RefObject<HTMLInputElement | null>;
  disabled: boolean;
  onLeave: () => void;
}) => {
  const { t } = useTranslation();
  const silhouette = useRef<HTMLButtonElement>(null);
  const didPressBeginHere = useRef(false);

  useEffect(() => {
    const picker = input.current;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      onLeave();
    };
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && silhouette.current?.contains(event.target) === true) {
        return;
      }
      onLeave();
    };

    picker?.addEventListener('cancel', onLeave);
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => {
      picker?.removeEventListener('cancel', onLeave);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('pointerdown', onPointerDown, true);
    };
  }, [input, onLeave]);

  return (
    <button
      className={cn(
        'absolute cursor-pointer rounded-card border border-dashed border-border-strong bg-surface/80',
        'text-foreground-muted transition-colors hover:bg-surface hover:text-foreground',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        'disabled:pointer-events-none disabled:opacity-50',
      )}
      disabled={disabled}
      onClick={(event) => {
        // A keyboard activation has a detail of 0 and no press before it.
        if (event.detail !== 0 && !didPressBeginHere.current) return;
        didPressBeginHere.current = false;
        input.current?.click();
      }}
      onPointerDown={(event) => {
        event.stopPropagation();
        didPressBeginHere.current = true;
      }}
      ref={silhouette}
      style={{
        fontSize: Math.max(MIN_LABEL_FONT_SIZE, LABEL_FONT_SIZE * viewport.scale),
        height: PLACEMENT_SIZE[kind].height * viewport.scale,
        left: at.x * viewport.scale + viewport.x,
        top: at.y * viewport.scale + viewport.y,
        width: PLACEMENT_SIZE[kind].width * viewport.scale,
      }}
      type="button"
    >
      {t(CHOOSE_FILE_LABELS[kind])}
    </button>
  );
};
