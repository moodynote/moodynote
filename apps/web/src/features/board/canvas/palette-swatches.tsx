import { INK_PALETTE, NOTE_PALETTE, inkColor, paperBackground } from '@moodynote/ui';
import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { CustomSwatch } from './custom-swatch';
import { SwatchDot } from './swatch-dot';

type ChoiceProps = {
  current: string;
  onPick: (hex: string) => void;
  pickerOpensDown?: boolean;
  swatchStyle?: CSSProperties | undefined;
};

const PaletteSwatches = ({
  palette,
  paint,
  current,
  onPick,
  pickerOpensDown = false,
  swatchStyle,
}: ChoiceProps & {
  palette: typeof INK_PALETTE | typeof NOTE_PALETTE;
  paint: (hex: string) => string;
}) => {
  const { t } = useTranslation();

  return (
    <>
      {palette.map((entry) => (
        <SwatchDot
          aria-label={t(`color.${entry.name}`)}
          aria-pressed={entry.hex === current}
          key={entry.name}
          onClick={() => onPick(entry.hex)}
          selected={entry.hex === current}
          style={{ background: paint(entry.hex), ...swatchStyle }}
        />
      ))}
      <CustomSwatch
        current={current}
        isSelected={!palette.some((entry) => entry.hex === current)}
        onPick={onPick}
        openDown={pickerOpensDown}
        paint={paint}
        swatchStyle={swatchStyle}
      />
    </>
  );
};

export const InkSwatches = (props: ChoiceProps) => (
  <PaletteSwatches {...props} paint={inkColor} palette={INK_PALETTE} />
);

export const PaperSwatches = (props: ChoiceProps) => (
  <PaletteSwatches {...props} paint={paperBackground} palette={NOTE_PALETTE} />
);
