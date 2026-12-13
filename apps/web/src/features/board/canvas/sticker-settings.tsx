import { STAMP_WORD_MAX_LENGTH } from '@moodynote/shared-types';
import { Button, TextField, cn, inkColor } from '@moodynote/ui';
import { useRef, type KeyboardEvent, type MouseEvent, type PointerEvent, type Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { InkSwatches } from './ink-swatches';
import { BlankStamp, StampView } from './stamp-view';
import {
  STAMP_TILES,
  inkFor,
  stampOf,
  stampSize,
  withInk,
  withWord,
  type StampPad,
} from './stickers';
import type { PlacementHandlers } from './use-drag-to-place';

const TILE_STAMP_HEIGHT = 32;
const WORD_STAMP_HEIGHT = 44;
const WORD_STAMP_MAX_WIDTH = 236;

/** Dark under an ink too light for the panel, transparent under any other. */
const groundFor = (ink: string): string =>
  `oklch(from ${inkColor(ink)} 0.4 0 h / clamp(0, (l - 0.8) * 20, 1))`;

export const StickerSettings = ({
  pad,
  onPad,
  drag,
  onPlace,
  ref,
}: {
  pad: StampPad;
  onPad: (pad: StampPad) => void;
  /** Moves the stamp the pad holds, whichever of them is under the hand. */
  drag: PlacementHandlers;
  onPlace: (held: StampPad['held']) => void;
  ref?: Ref<HTMLDivElement>;
}) => {
  const { t } = useTranslation();
  const field = useRef<HTMLInputElement>(null);
  const now = new Date();
  const hasWord = pad.word.trim() !== '';
  const word = stampOf(pad, 'word', now);
  const wordSize = stampSize(word);

  const grip = (held: StampPad['held']) => ({
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.button === 0) onPad({ ...pad, held });
      drag.onPointerDown(event);
    },
    onPointerMove: drag.onPointerMove,
    onPointerUp: drag.onPointerUp,
    onPointerCancel: drag.onPointerCancel,
    // A click chooses the stamp whose ink is changed. The keyboard, whose click has a detail of 0,
    // cannot drag, so it places.
    onClick: (event: MouseEvent) => {
      if (event.detail === 0) onPlace(held);
    },
    // Enter held down clicks again and again.
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if (event.key === 'Enter' && event.repeat) event.preventDefault();
    },
  });

  return (
    <div
      aria-label={t('sticker.panel')}
      className="pointer-events-auto relative z-[var(--z-raised)] flex w-[17rem] select-none flex-col gap-1.5 rounded-panel bg-surface p-1.5 shadow-floating"
      ref={ref}
      role="group"
    >
      <div
        aria-label={t('sticker.ink')}
        className="flex items-center justify-between px-1 pt-1"
        role="group"
      >
        <InkSwatches current={inkFor(pad, pad.held)} onPick={(hex) => onPad(withInk(pad, hex))} />
      </div>
      <span aria-hidden className="h-px bg-border" />
      <div className="grid grid-cols-6 gap-1">
        {STAMP_TILES.map((tile) => (
          <Button
            {...grip(tile)}
            aria-label={t(`sticker.stamp.${tile}`)}
            aria-pressed={tile === pad.held}
            className="cursor-grab touch-none active:cursor-grabbing"
            key={tile}
            selected={tile === pad.held}
            size="icon"
            title={t(`sticker.stamp.${tile}`)}
            variant="tool"
          >
            <span
              className="grid size-9 place-items-center rounded-item"
              style={{ background: groundFor(inkFor(pad, tile)) }}
            >
              <StampView height={TILE_STAMP_HEIGHT} seed={tile} stamp={stampOf(pad, tile, now)} />
            </span>
          </Button>
        ))}
      </div>
      <span aria-hidden className="h-px bg-border" />
      {hasWord ? (
        <button
          {...grip('word')}
          aria-pressed={pad.held === 'word'}
          className={cn(
            'grid h-16 cursor-grab touch-none place-items-center rounded-tool transition-colors active:cursor-grabbing',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
            pad.held === 'word' ? 'bg-accent/15' : 'hover:bg-surface-muted',
          )}
          type="button"
        >
          <span className="rounded-item p-1" style={{ background: groundFor(inkFor(pad, 'word')) }}>
            <StampView
              height={Math.min(
                WORD_STAMP_HEIGHT,
                (WORD_STAMP_MAX_WIDTH * wordSize.height) / wordSize.width,
              )}
              seed="word"
              stamp={word}
            />
          </span>
        </button>
      ) : (
        <div
          className="grid h-16 cursor-text place-items-center"
          onClick={() => field.current?.focus()}
        >
          <BlankStamp color={inkFor(pad, 'word')} height={WORD_STAMP_HEIGHT} />
        </div>
      )}
      <TextField
        className="h-8 w-full px-3 text-sm"
        hideLabel
        label={t('sticker.word')}
        maxLength={STAMP_WORD_MAX_LENGTH}
        onChange={(event) => onPad(withWord(pad, event.target.value))}
        onFocus={() => {
          if (hasWord) onPad({ ...pad, held: 'word' });
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') event.currentTarget.blur();
        }}
        placeholder={t('sticker.word')}
        ref={field}
        value={pad.word}
      />
    </div>
  );
};
