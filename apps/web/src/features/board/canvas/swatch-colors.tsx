import { cn } from '@moodynote/ui';
import { useTranslation } from 'react-i18next';
import { CustomSwatch } from './custom-swatch';
import { DEFAULT_SWATCH_COLOR, SWATCH_MAX } from './swatches';

const buttonClasses = cn(
  'rounded-full px-2.5 py-1 text-xs text-foreground-muted transition-colors hover:text-foreground',
  'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
);

export const SwatchColors = ({
  colors,
  onChange,
  pickerOpensDown = false,
}: {
  colors: readonly string[];
  onChange: (colors: string[]) => void;
  pickerOpensDown?: boolean;
}) => {
  const { t } = useTranslation();

  return (
    <>
      <div className="flex items-center gap-0.5 pr-1">
        {colors.map((hex, index) => (
          <CustomSwatch
            isSelected
            current={hex}
            // Keyed by position: a colour in the key would remount the open picker on every pick.
            key={index}
            onPick={(next) =>
              onChange(colors.map((color, colorIndex) => (colorIndex === index ? next : color)))
            }
            openDown={pickerOpensDown}
            paint={(color) => color}
          />
        ))}
      </div>
      <button
        aria-label={t('swatch.add')}
        className={buttonClasses}
        disabled={colors.length >= SWATCH_MAX}
        onClick={() => onChange([...colors, colors.at(-1) ?? DEFAULT_SWATCH_COLOR])}
        type="button"
      >
        +
      </button>
      <button
        aria-label={t('swatch.remove')}
        className={buttonClasses}
        disabled={colors.length <= 1}
        onClick={() => onChange(colors.slice(0, -1))}
        type="button"
      >
        −
      </button>
    </>
  );
};
