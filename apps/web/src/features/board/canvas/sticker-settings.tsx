import { Button, inkColor } from '@moodynote/ui';
import type { KeyboardEvent, MouseEvent, PointerEvent, Ref } from 'react';
import { useTranslation } from 'react-i18next';
import { InkSwatches } from './palette-swatches';
import { StampField } from './stamp-field';
import { StampView } from './stamp-view';
import { STAMP_TILES, inkFor, stampOf, withInk, withWord, type StampPad } from './stickers';
import type { PlacementHandlers } from './use-drag-to-place';

const TILE_STAMP_HEIGHT = 32;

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
  const now = new Date();

  const grip = (held: StampPad['held']) => ({
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.button === 0) onPad({ ...pad, held });
      drag.onPointerDown(event);
    },
    onPointerMove: drag.onPointerMove,
    onPointerUp: drag.onPointerUp,
    onPointerCancel: drag.onPointerCancel,
    // Enter held down clicks again and again.
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      if (event.key === 'Enter' && event.repeat) event.preventDefault();
    },
  });

  return (
    <div
      aria-label={t('sticker.panel')}
      className="pointer-events-auto relative z-[var(--z-raised)] flex w-[17rem] select-none flex-col gap-1.5 rounded-panel bg-surface p-1.5 shadow-floating max-sm:w-full max-sm:rounded-card"
      ref={ref}
      role="group"
    >
      <div
        aria-label={t('sticker.ink')}
        className="flex items-center justify-between px-1 pt-1 max-sm:px-1.5 max-sm:py-2"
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
            className="cursor-grab touch-none active:cursor-grabbing max-sm:h-13 max-sm:w-full"
            key={tile}
            // A click chooses the stamp whose ink is changed. The keyboard, whose click has a detail
            // of 0, cannot drag, so it places.
            onClick={(event: MouseEvent) => {
              if (event.detail === 0) onPlace(tile);
            }}
            selected={tile === pad.held}
            size="icon"
            title={t(`sticker.stamp.${tile}`)}
            variant="tool"
          >
            <span
              className="grid size-9 place-items-center rounded-item max-sm:size-12"
              style={{ background: groundFor(inkFor(pad, tile)) }}
            >
              <StampView height={TILE_STAMP_HEIGHT} seed={tile} stamp={stampOf(pad, tile, now)} />
            </span>
          </Button>
        ))}
      </div>
      <span aria-hidden className="h-px bg-border" />
      <StampField
        color={inkFor(pad, 'word')}
        grip={grip('word')}
        ground={groundFor(inkFor(pad, 'word'))}
        onHold={() => onPad({ ...pad, held: 'word' })}
        onPlace={() => onPlace('word')}
        onWrite={(word) => onPad(withWord(pad, word))}
        word={pad.word}
      />
    </div>
  );
};
