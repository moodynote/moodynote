import { Button, TextField, cn } from '@moodynote/ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { EMOJI_FONT, STICKER_SET, firstEmoji } from './stickers';

export const StickerSettings = ({
  current,
  recent,
  onPick,
}: {
  current: string;
  recent: readonly string[];
  onPick: (emoji: string) => void;
}) => {
  const { t } = useTranslation();
  const [typed, setTyped] = useState('');

  const renderChoice = (emoji: string, key: string) => (
    <Button
      aria-pressed={emoji === current}
      className="text-xl leading-none"
      key={key}
      onClick={() => {
        setTyped('');
        onPick(emoji);
      }}
      selected={emoji === current}
      size="icon-sm"
      style={{ fontFamily: EMOJI_FONT }}
      variant="tool"
    >
      {emoji}
    </Button>
  );

  return (
    <div
      aria-label={t('sticker.panel')}
      className="pointer-events-auto flex w-[16.5rem] flex-col gap-1.5 rounded-panel bg-surface p-1.5 shadow-floating"
      role="group"
    >
      {recent.length > 0 && (
        <>
          <div aria-label={t('sticker.recent')} className="flex gap-1" role="group">
            {recent.map((emoji) => renderChoice(emoji, `recent-${emoji}`))}
          </div>
          <span aria-hidden className="h-px bg-border" />
        </>
      )}
      <div className="grid grid-cols-8 gap-1">
        {STICKER_SET.map((emoji) => renderChoice(emoji, emoji))}
      </div>
      <TextField
        className={cn(
          'h-8 w-full px-3 text-sm',
          typed !== '' && firstEmoji(typed) === current && 'outline-2 outline-accent',
        )}
        hideLabel
        label={t('sticker.any')}
        onChange={(event) => {
          setTyped(event.target.value);
          const emoji = firstEmoji(event.target.value);
          if (emoji !== null) onPick(emoji);
        }}
        placeholder={t('sticker.any')}
        value={typed}
      />
    </div>
  );
};
