import { Menu, MenuItem, MenuSeparator, cn } from '@moodynote/ui';
import { useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { create } from 'zustand';
import { showToast } from '../../shell/toast';
import { useCommands } from '../commands/commands';
import { canExport, type BoardPicture } from './snapshot';
import { fileName } from './paths';
import { pictureFile, saveFile, type ExportFormat } from './save';

/** Null until the browser has answered. */
export const useCanExport = (): boolean | null => {
  const [supported, setSupported] = useState<boolean | null>(null);
  useEffect(() => {
    let isCurrent = true;
    void canExport().then((answer) => {
      if (isCurrent) setSupported(answer);
    });
    return () => {
      isCurrent = false;
    };
  }, []);
  return supported;
};

export const useExportRun = <T = ExportFormat,>(
  run: (what: T) => Promise<void>,
): { working: boolean; start: (what: T) => void } => {
  const { t } = useTranslation();
  const [working, setWorking] = useState(false);
  const isRunning = useRef(false);
  const latestRun = useRef(run);
  latestRun.current = run;

  const start = (what: T) => {
    if (isRunning.current) return;
    isRunning.current = true;
    setWorking(true);
    latestRun.current(what).then(
      () => {
        isRunning.current = false;
        setWorking(false);
        showToast({ text: t('export.ready') });
      },
      () => {
        isRunning.current = false;
        setWorking(false);
        showToast({
          text: t('export.failed'),
          failed: true,
          action: { label: t('export.retry'), run: () => start(what) },
        });
      },
    );
  };
  return { working, start };
};

export const savePicture = async (
  draw: () => Promise<BoardPicture>,
  format: ExportFormat,
  title: string,
  fallback: string,
): Promise<void> => {
  const picture = await draw();
  saveFile(await pictureFile(picture, format), `${fileName(title, fallback)}.${format}`);
};

export const ExportMenu = ({
  trigger,
  onExport,
  onTemplate,
  align = 'end',
}: {
  trigger: ReactElement;
  onExport: (format: ExportFormat) => void;
  onTemplate?: (() => void) | undefined;
  align?: 'start' | 'center' | 'end';
}) => {
  const { t } = useTranslation();
  const supported = useCanExport();

  return (
    <Menu align={align} className="min-w-40" trigger={trigger}>
      {supported === false ? (
        <p className="px-2.5 py-2 text-sm text-foreground-muted">{t('export.unsupported')}</p>
      ) : (
        <>
          <MenuItem icon={<PictureGlyph />} onSelect={() => onExport('png')}>
            {t('export.png')}
          </MenuItem>
          <MenuItem icon={<PageGlyph />} onSelect={() => onExport('pdf')}>
            {t('export.pdf')}
          </MenuItem>
        </>
      )}
      {onTemplate !== undefined && (
        <>
          <MenuSeparator />
          <MenuItem icon={<TemplateGlyph />} onSelect={onTemplate}>
            {t('templates.save')}
          </MenuItem>
        </>
      )}
    </Menu>
  );
};

const Glyph = ({ className = 'size-4', children }: { className?: string; children: ReactNode }) => (
  <svg
    aria-hidden="true"
    className={className}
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

export const ExportGlyph = ({ className }: { className?: string }) => (
  <Glyph className={className}>
    <path d="M12 4v11" />
    <path d="m7 10 5 5 5-5" />
    <path d="M5 20h14" />
  </Glyph>
);

const PictureGlyph = () => (
  <Glyph>
    <rect height="16" rx="2" width="18" x="3" y="4" />
    <circle cx="9" cy="9.5" r="1.5" />
    <path d="m21 16-5-5-9 9" />
  </Glyph>
);

const PageGlyph = () => (
  <Glyph>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
    <path d="M14 3v5h5" />
    <path d="M9 13h6M9 17h4" />
  </Glyph>
);

const TemplateGlyph = () => (
  <Glyph>
    <rect height="16" rx="2" width="18" x="3" y="4" />
    <path d="M10 4v16M10 12h11" />
  </Glyph>
);

export const ExportSpinner = ({ className = 'size-4' }: { className?: string }) => (
  <Glyph className={cn('animate-spin', className)}>
    <path d="M21 12a9 9 0 1 1-9-9" />
  </Glyph>
);

type BoardExport = {
  title: string;
  draw: () => Promise<BoardPicture>;
  // Null when the user may not make boards or the board is empty.
  saveTemplate: (() => void) | null;
};

export const useBoardExport = create<{
  board: BoardExport | null;
  set: (board: BoardExport | null) => void;
}>((set) => ({ board: null, set: (board) => set({ board }) }));

export const BoardExportButton = () => {
  const { t } = useTranslation();
  const board = useBoardExport((state) => state.board);
  const { working, start } = useExportRun(async (format) => {
    if (board === null) return;
    await savePicture(board.draw, format, board.title, t('board.card'));
  });
  useCommands('bar-export', () => {
    if (board === null) return [];
    const formats = (['png', 'pdf'] as const).map((format) => ({
      id: `export-${format}`,
      group: 'board' as const,
      label: t('commands.export', { format: t(`export.${format}`) }),
      keywords: t('commands.words.export'),
      run: () => start(format),
    }));
    const { saveTemplate } = board;
    return saveTemplate === null
      ? formats
      : [
          ...formats,
          {
            id: 'save-template',
            group: 'board' as const,
            label: t('templates.saveBoard'),
            keywords: t('commands.words.template'),
            run: saveTemplate,
          },
        ];
  });
  if (board === null) return null;

  return (
    <ExportMenu
      onExport={start}
      onTemplate={board.saveTemplate ?? undefined}
      trigger={
        <button
          aria-busy={working}
          aria-label={t('export.title')}
          className={cn(
            'flex h-8 min-w-8 shrink-0 items-center justify-center gap-1.5 rounded-item px-2 text-sm',
            'text-foreground-muted transition-colors hover:bg-surface-muted hover:text-foreground',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
          )}
          title={t('export.title')}
          type="button"
        >
          {working ? <ExportSpinner /> : <ExportGlyph />}
          <span className="max-md:hidden">{t('export.title')}</span>
        </button>
      }
    />
  );
};
