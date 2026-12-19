import type { BoardViewSettings } from '@moodynote/board-doc';
import { Button, Menu, MenuCheckItem } from '@moodynote/ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

const Glyph = ({ children }: { children: ReactNode }) => (
  <svg
    aria-hidden="true"
    className="size-4"
    fill="none"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth={1.5}
    viewBox="0 0 24 24"
  >
    {children}
  </svg>
);

export const ZOOM_GLYPH = {
  out: (
    <Glyph>
      <path d="M6 12h12" />
    </Glyph>
  ),
  in: (
    <Glyph>
      <path d="M12 6v12" />
      <path d="M6 12h12" />
    </Glyph>
  ),
  fit: (
    <Glyph>
      <path d="M9 4H5.5A1.5 1.5 0 0 0 4 5.5V9" />
      <path d="M15 4h3.5A1.5 1.5 0 0 1 20 5.5V9" />
      <path d="M20 15v3.5a1.5 1.5 0 0 1-1.5 1.5H15" />
      <path d="M9 20H5.5A1.5 1.5 0 0 1 4 18.5V15" />
    </Glyph>
  ),
} as const;

export const ZoomControls = ({
  scale,
  view,
  onIn,
  onOut,
  onReset,
  onFit,
  onView,
  isMinimapShown,
  onMinimap,
}: {
  scale: number;
  view: BoardViewSettings;
  onIn: () => void;
  onOut: () => void;
  onReset: () => void;
  onFit: () => void;
  // Undefined on a board this client may not write to.
  onView?: (patch: Partial<BoardViewSettings>) => void;
  isMinimapShown: boolean;
  onMinimap: () => void;
}) => {
  const { t } = useTranslation();

  return (
    <div className="flex items-center gap-0.5 rounded-group bg-surface p-1 shadow-floating">
      <Button aria-label={t('board.zoomOut')} onClick={onOut} size="icon-sm" variant="ghost">
        {ZOOM_GLYPH.out}
      </Button>

      <button
        className="h-8 min-w-12 rounded-item px-1 text-center text-xs tabular-nums text-foreground-muted transition-colors hover:bg-surface-muted hover:text-foreground"
        onClick={onReset}
        title={t('board.zoomReset')}
        type="button"
      >
        {Math.round(scale * 100)}%
      </button>

      <Button aria-label={t('board.zoomIn')} onClick={onIn} size="icon-sm" variant="ghost">
        {ZOOM_GLYPH.in}
      </Button>

      <Button aria-label={t('board.zoomFit')} onClick={onFit} size="icon-sm" variant="ghost">
        {ZOOM_GLYPH.fit}
      </Button>

      <Button
        aria-label={t('board.minimap')}
        aria-pressed={isMinimapShown}
        onClick={onMinimap}
        selected={isMinimapShown}
        size="icon-sm"
        variant="tool"
      >
        <Glyph>
          <rect height="14" rx="1.5" width="17" x="3.5" y="5" />
          <rect height="5" rx="0.5" width="6" x="12" y="11" />
        </Glyph>
      </Button>

      {onView !== undefined && (
        <Menu
          align="end"
          trigger={
            <Button aria-label={t('board.viewSettings')} size="icon-sm" variant="ghost">
              <svg aria-hidden="true" className="size-4" fill="currentColor" viewBox="0 0 24 24">
                {[5, 12, 19].flatMap((y) =>
                  [5, 12, 19].map((x) => <circle cx={x} cy={y} key={`${x}:${y}`} r="1.4" />),
                )}
              </svg>
            </Button>
          }
        >
          <MenuCheckItem
            checked={view.showDotGrid}
            onCheckedChange={(showDotGrid) => onView({ showDotGrid })}
          >
            {t('board.dotGrid')}
          </MenuCheckItem>
          <MenuCheckItem
            checked={view.snapToGrid}
            onCheckedChange={(snapToGrid) => onView({ snapToGrid })}
          >
            {t('board.snapToGrid')}
          </MenuCheckItem>
          <MenuCheckItem
            checked={view.snapToCards}
            onCheckedChange={(snapToCards) => onView({ snapToCards })}
          >
            {t('board.snapToCards')}
          </MenuCheckItem>
        </Menu>
      )}
    </div>
  );
};
