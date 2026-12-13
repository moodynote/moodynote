import { STAMP_WORD_MAX_LENGTH } from '@moodynote/shared-types';
import { Button, TextField, cn, inkColor } from '@moodynote/ui';
import { useTranslation } from 'react-i18next';
import { InkSwatches } from './ink-swatches';
import { StampView } from './stamp-view';
import { STAMP_TILES, inkFor, stampOf, withInk, withWord, type StampPad } from './stickers';

const TILE_STAMP_HEIGHT = 32;

/** Dark under an ink too light for the panel, transparent under any other. */
const groundFor = (ink: string): string =>
  `oklch(from ${inkColor(ink)} 0.4 0 h / clamp(0, (l - 0.8) * 20, 1))`;

export const StickerSettings = ({
  pad,
  onPad,
}: {
  pad: StampPad;
  onPad: (pad: StampPad) => void;
}) => {
  const { t } = useTranslation();
  const now = new Date();

  return (
    <div
      aria-label={t('sticker.panel')}
      className="pointer-events-auto relative z-[var(--z-raised)] flex w-[17rem] flex-col gap-1.5 rounded-panel bg-surface p-1.5 shadow-floating"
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
            aria-label={t(`sticker.stamp.${tile}`)}
            aria-pressed={tile === pad.held}
            key={tile}
            onClick={() => onPad({ ...pad, held: tile })}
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
      <TextField
        className={cn('h-8 w-full px-3 text-sm', pad.held === 'word' && 'outline-2 outline-accent')}
        hideLabel
        label={t('sticker.word')}
        maxLength={STAMP_WORD_MAX_LENGTH}
        onChange={(event) => onPad(withWord(pad, event.target.value))}
        onFocus={() => {
          if (pad.word.trim() !== '') onPad({ ...pad, held: 'word' });
        }}
        placeholder={t('sticker.word')}
        value={pad.word}
      />
    </div>
  );
};
