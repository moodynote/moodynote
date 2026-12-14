import { INK_PALETTE, cn, inkColor } from '@moodynote/ui';
import { useTranslation } from 'react-i18next';
import { CustomSwatch } from './custom-swatch';

export const InkSwatches = ({
  current,
  onPick,
  pickerOpensDown = false,
}: {
  current: string;
  onPick: (hex: string) => void;
  pickerOpensDown?: boolean;
}) => {
  const { t } = useTranslation();

  return (
    <>
      {INK_PALETTE.map((entry) => (
        <button
          aria-label={t(`color.${entry.name}`)}
          aria-pressed={entry.hex === current}
          className={cn(
            'size-5 rounded-full border transition-transform hover:scale-110',
            entry.hex === current ? 'border-foreground' : 'border-border',
          )}
          key={entry.name}
          onClick={() => onPick(entry.hex)}
          style={{ background: inkColor(entry.hex) }}
          type="button"
        />
      ))}
      <CustomSwatch
        isSelected={!INK_PALETTE.some((entry) => entry.hex === current)}
        current={current}
        onPick={onPick}
        openDown={pickerOpensDown}
        paint={inkColor}
      />
    </>
  );
};
