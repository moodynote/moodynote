import type { BoardViewSettings } from '@moodynote/board-doc';
import type { BoardId, WorkspaceId } from '@moodynote/shared-types';
import { Sheet, cn } from '@moodynote/ui';
import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { create } from 'zustand';
import { offeredCommands } from '../../commands/commands';
import { ExportGlyph, useCanExport } from '../../export/export-menu';
import { ShareGlyph } from '../../share/share-panel';
import { FavoriteStar } from '../../workspace/favorite-star';
import { Glyph } from '../canvas/tool-tile';
import { ZOOM_GLYPH } from '../canvas/zoom-controls';
import { useFollowStore } from '../follow-store';
import { HistoryGlyph } from '../history-button';
import { PresentGlyph, StopGlyph } from '../presence-bar';
import { TrashGlyph } from '../trash-button';
import { SheetRow, SheetSwitch, SheetTile, SheetTiles, TouchIconButton } from './foot';
import { leaveSheet } from './leave-sheet';

export const useBoardMenu = create<{ open: boolean; setOpen: (open: boolean) => void }>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));

const MORE_GLYPH = (
  <svg aria-hidden="true" fill="currentColor" viewBox="0 0 24 24">
    <circle cx="5.5" cy="12" r="1.7" />
    <circle cx="12" cy="12" r="1.7" />
    <circle cx="18.5" cy="12" r="1.7" />
  </svg>
);

const BACK_GLYPH = (
  <Glyph>
    <path d="m14.5 5-7 7 7 7" />
  </Glyph>
);

export const BoardMenuButton = ({ className }: { className?: string }) => {
  const { t } = useTranslation();
  const isOpen = useBoardMenu((state) => state.open);
  const setOpen = useBoardMenu((state) => state.setOpen);

  return (
    <TouchIconButton
      aria-expanded={isOpen}
      aria-haspopup="dialog"
      className={cn('text-foreground-muted', className)}
      glyph={MORE_GLYPH}
      label={t('board.menu')}
      onClick={() => setOpen(true)}
    />
  );
};

type ViewProps = {
  scale: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomReset: () => void;
  isMinimapShown: boolean;
  onMinimap: () => void;
  view: BoardViewSettings;
  /** Undefined on a board this client may not write to. */
  onView: ((patch: Partial<BoardViewSettings>) => void) | undefined;
};

type BoardMenuProps = ViewProps & {
  boardId: BoardId | undefined;
  workspaceId: WorkspaceId | undefined;
  title: string;
  /** Null on the board that is the workspace. */
  workspaceName: string | null;
};

export const BoardMenu = (props: BoardMenuProps) => {
  const { t } = useTranslation();
  const isOpen = useBoardMenu((state) => state.open);
  const setOpen = useBoardMenu((state) => state.setOpen);
  useEffect(() => () => setOpen(false), [setOpen]);

  return (
    <Sheet
      closeLabel={t('common.close')}
      label={t('board.menu')}
      onClose={() => setOpen(false)}
      open={isOpen}
    >
      {isOpen && <BoardMenuPages {...props} onLeave={() => leaveSheet(() => setOpen(false))} />}
    </Sheet>
  );
};

const BoardMenuPages = ({
  boardId,
  workspaceId,
  title,
  workspaceName,
  onLeave,
  ...view
}: BoardMenuProps & { onLeave: () => void }) => {
  const { t } = useTranslation();
  const [isExporting, setIsExporting] = useState(false);
  const isPresenting = useFollowStore((state) => state.presenting);
  const offered = new Map(offeredCommands().map((command) => [command.id, command]));

  const leaveFor = (commandId: string) => () => {
    const command = offered.get(commandId);
    onLeave();
    command?.run();
  };

  if (isExporting) {
    return (
      <ExportPage
        canSaveTemplate={offered.has('save-template')}
        leaveFor={leaveFor}
        onBack={() => setIsExporting(false)}
      />
    );
  }

  const tiles: {
    commandId: string;
    label: string;
    name?: string;
    glyph: ReactNode;
    onClick: () => void;
  }[] = [
    {
      commandId: 'share',
      label: t('share.title'),
      glyph: <ShareGlyph />,
      onClick: leaveFor('share'),
    },
    {
      commandId: 'present',
      label: t(isPresenting ? 'follow.stop' : 'follow.present'),
      name: t(isPresenting ? 'follow.stopPresenting' : 'follow.present'),
      glyph: isPresenting ? <StopGlyph /> : <PresentGlyph />,
      onClick: leaveFor('present'),
    },
    {
      commandId: 'export-png',
      label: t('export.title'),
      glyph: <ExportGlyph />,
      onClick: () => setIsExporting(true),
    },
    {
      commandId: 'history',
      label: t('history.title'),
      glyph: <HistoryGlyph />,
      onClick: leaveFor('history'),
    },
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-3 pl-1">
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-display text-xl leading-snug">{title}</h2>
          {workspaceName !== null && (
            <p className="truncate text-body text-foreground-muted">{workspaceName}</p>
          )}
        </div>
        {boardId !== undefined && workspaceId !== undefined && (
          <FavoriteStar
            boardId={boardId}
            className="size-11 rounded-control [&_svg]:size-6.5"
            workspaceId={workspaceId}
          />
        )}
      </div>

      <SheetTiles>
        {tiles
          .filter(({ commandId }) => offered.has(commandId))
          .map(({ commandId, ...tile }) => (
            <SheetTile {...tile} className="h-20 [&_svg]:size-6.5" key={commandId} />
          ))}
      </SheetTiles>

      <div className="flex flex-col divide-y divide-border px-1">
        <ViewRows {...view} />
        {offered.has('trash') && (
          <SheetRow glyph={<TrashGlyph />} label={t('trash.title')} onClick={leaveFor('trash')} />
        )}
      </div>
    </div>
  );
};

const ViewRows = ({
  scale,
  onZoomIn,
  onZoomOut,
  onZoomReset,
  isMinimapShown,
  onMinimap,
  view,
  onView,
}: ViewProps) => {
  const { t } = useTranslation();

  return (
    <>
      <div className="flex h-14 items-center justify-between text-base">
        <span>{t('board.zoom')}</span>
        <div className="flex items-center rounded-control bg-surface-muted">
          <TouchIconButton glyph={ZOOM_GLYPH.out} label={t('board.zoomOut')} onClick={onZoomOut} />
          <button
            className="h-11 min-w-14 rounded-control text-center tabular-nums focus-visible:outline-2 focus-visible:outline-accent"
            onClick={onZoomReset}
            title={t('board.zoomReset')}
            type="button"
          >
            {Math.round(scale * 100)}%
          </button>
          <TouchIconButton glyph={ZOOM_GLYPH.in} label={t('board.zoomIn')} onClick={onZoomIn} />
        </div>
      </div>
      <SheetSwitch checked={isMinimapShown} label={t('board.minimap')} onChange={onMinimap} />
      {onView !== undefined && (
        <>
          <SheetSwitch
            checked={view.showDotGrid}
            label={t('board.dotGrid')}
            onChange={(showDotGrid) => onView({ showDotGrid })}
          />
          <SheetSwitch
            checked={view.snapToGrid}
            label={t('board.snapToGrid')}
            onChange={(snapToGrid) => onView({ snapToGrid })}
          />
          <SheetSwitch
            checked={view.snapToCards}
            label={t('board.snapToCards')}
            onChange={(snapToCards) => onView({ snapToCards })}
          />
        </>
      )}
    </>
  );
};

const ExportPage = ({
  canSaveTemplate,
  leaveFor,
  onBack,
}: {
  canSaveTemplate: boolean;
  leaveFor: (commandId: string) => () => void;
  onBack: () => void;
}) => {
  const { t } = useTranslation();
  const isUnsupported = useCanExport() === false;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-1">
        <TouchIconButton autoFocus glyph={BACK_GLYPH} label={t('common.back')} onClick={onBack} />
        <h2 className="font-display text-xl leading-snug">{t('export.title')}</h2>
      </div>
      <div className="flex flex-col divide-y divide-border px-1">
        {isUnsupported ? (
          <p className="py-3 text-base text-foreground-muted">{t('export.unsupported')}</p>
        ) : (
          <>
            <SheetRow label={t('export.png')} onClick={leaveFor('export-png')} />
            <SheetRow label={t('export.pdf')} onClick={leaveFor('export-pdf')} />
          </>
        )}
        {canSaveTemplate && (
          <SheetRow label={t('templates.save')} onClick={leaveFor('save-template')} />
        )}
      </div>
    </div>
  );
};
