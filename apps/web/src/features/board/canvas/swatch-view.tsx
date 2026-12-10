import { useTranslation } from 'react-i18next';
import type { CanvasElement } from './elements';
import { swatchLayout, type Swatch } from './swatches';

export const SwatchBody = ({
  swatch,
  element,
  copiedColor,
}: {
  swatch: Swatch;
  element: CanvasElement;
  copiedColor: string | null;
}) => {
  const { t } = useTranslation();
  const layout = swatchLayout(swatch.colors.length);
  const scale = Math.min(element.width / layout.width, element.height / layout.height);

  return (
    <div className="relative shrink-0 grow basis-auto select-none">
      <div
        className="absolute left-0 top-0 flex origin-top-left"
        style={{
          width: element.width / scale,
          height: element.height / scale,
          transform: `scale(${scale})`,
        }}
      >
        {swatch.colors.map((hex, index) => (
          <div
            className="flex min-w-0 flex-1 flex-col"
            data-swatch-colour={hex}
            key={`${String(index)}:${hex}`}
          >
            <div className="grow" style={{ background: hex }} />
            <span className="px-1 py-2.5 text-center font-mono text-[11px] uppercase tabular-nums text-foreground-muted">
              {copiedColor === hex ? t('swatch.copied') : hex}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

export const colorUnder = (point: { x: number; y: number } | null): string | null => {
  if (point === null) return null;
  const stripe = document.elementFromPoint(point.x, point.y)?.closest('[data-swatch-colour]');
  return stripe?.getAttribute('data-swatch-colour') ?? null;
};
