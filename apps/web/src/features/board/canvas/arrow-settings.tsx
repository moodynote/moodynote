import { Button } from '@moodynote/ui';
import { useTranslation } from 'react-i18next';
import { CurvatureGlyph, HeadGlyph, LineStyleGlyph } from './arrow-glyph';
import { ARROWHEADS, CURVATURES, LINE_STYLES, type ArrowEndKey, type ArrowStyle } from './arrows';
import { InkSwatches } from './palette-swatches';

const SETTING_CLASSES = 'max-sm:h-11 max-sm:flex-1 max-sm:rounded-control';
const ROW_CLASSES = 'flex items-center gap-1';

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
        className={SETTING_CLASSES}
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
      <div className="flex items-center gap-1 max-sm:justify-between max-sm:px-1.5 max-sm:py-2">
        <InkSwatches
          current={style.color}
          onPick={(color) => onChange({ color })}
          pickerOpensDown={pickerOpensDown}
        />
      </div>

      <div className="flex items-center gap-1 max-sm:flex-col max-sm:items-stretch">
        <div className={ROW_CLASSES}>
          {CURVATURES.map((curvature) => (
            <Button
              aria-label={t(`canvas.arrow.curvature.${curvature}`)}
              aria-pressed={style.curvature === curvature}
              className={SETTING_CLASSES}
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
              className={SETTING_CLASSES}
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
        </div>

        <span aria-hidden className="mx-0.5 h-5 w-px bg-border max-sm:hidden" />

        <div className={ROW_CLASSES}>
          {heads('source')}

          <span aria-hidden className="mx-0.5 h-5 w-px bg-border" />

          {heads('target')}
        </div>
      </div>
    </div>
  );
};
