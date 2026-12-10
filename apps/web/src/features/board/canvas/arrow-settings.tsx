import { Button, INK_PALETTE, cn, inkColor } from '@moodynote/ui';
import { useTranslation } from 'react-i18next';
import { CurvatureGlyph, HeadGlyph, LineStyleGlyph } from './arrow-glyph';
import { ARROWHEADS, CURVATURES, LINE_STYLES, type ArrowEndKey, type ArrowStyle } from './arrows';
import { CustomSwatch } from './custom-swatch';

export const ArrowSettings = ({
  style,
  onChange,
  pickerOpensDown = false,
}: {
  style: ArrowStyle;
  onChange: (patch: Partial<ArrowStyle>) => void;
  pickerOpensDown?: boolean;
}) => {
  const { t } = useTranslation();

  const heads = (end: ArrowEndKey) => {
    const field = end === 'source' ? 'arrowheadStart' : 'arrowheadEnd';

    return ARROWHEADS.map((head) => (
      <Button
        aria-label={t(end === 'source' ? 'canvas.arrow.startHead' : 'canvas.arrow.endHead', {
          head: t(`canvas.arrow.head.${head}`),
        })}
        aria-pressed={style[field] === head}
        key={head}
        onClick={() => onChange({ [field]: head })}
        selected={style[field] === head}
        size="icon-sm"
        title={t(`canvas.arrow.head.${head}`)}
        variant="tool"
      >
        <HeadGlyph end={end} head={head} />
      </Button>
    ));
  };

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-1">
        {INK_PALETTE.map((entry) => (
          <button
            aria-label={t(`color.${entry.name}`)}
            aria-pressed={entry.hex === style.color}
            className={cn(
              'size-5 rounded-full border transition-transform hover:scale-110',
              entry.hex === style.color ? 'border-foreground' : 'border-border',
            )}
            key={entry.name}
            onClick={() => onChange({ color: entry.hex })}
            style={{ background: inkColor(entry.hex) }}
            type="button"
          />
        ))}
        <CustomSwatch
          isSelected={!INK_PALETTE.some((entry) => entry.hex === style.color)}
          current={style.color}
          onPick={(hex) => onChange({ color: hex })}
          openDown={pickerOpensDown}
          paint={inkColor}
        />
      </div>

      <div className="flex items-center gap-1">
        {CURVATURES.map((curvature) => (
          <Button
            aria-label={t(`canvas.arrow.curvature.${curvature}`)}
            aria-pressed={style.curvature === curvature}
            key={curvature}
            onClick={() => onChange({ curvature })}
            selected={style.curvature === curvature}
            size="icon-sm"
            title={t(`canvas.arrow.curvature.${curvature}`)}
            variant="tool"
          >
            <CurvatureGlyph curvature={curvature} />
          </Button>
        ))}

        <span aria-hidden className="mx-0.5 h-5 w-px bg-border" />

        {LINE_STYLES.map((lineStyle) => (
          <Button
            aria-label={t(`canvas.arrow.line.${lineStyle}`)}
            aria-pressed={style.lineStyle === lineStyle}
            key={lineStyle}
            onClick={() => onChange({ lineStyle })}
            selected={style.lineStyle === lineStyle}
            size="icon-sm"
            title={t(`canvas.arrow.line.${lineStyle}`)}
            variant="tool"
          >
            <LineStyleGlyph lineStyle={lineStyle} />
          </Button>
        ))}

        <span aria-hidden className="mx-0.5 h-5 w-px bg-border" />

        {heads('source')}

        <span aria-hidden className="mx-0.5 h-5 w-px bg-border" />

        {heads('target')}
      </div>
    </div>
  );
};
