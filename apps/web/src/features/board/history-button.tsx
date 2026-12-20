import { cn } from '@moodynote/ui';
import { useTranslation } from 'react-i18next';
import { useCommands } from '../commands/commands';
import { useTrashPanel } from './use-card-trash';
import { useHistoryPanel } from './use-versions';

export const HistoryGlyph = () => (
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
    <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
    <path d="M3 3v5h5" />
    <path d="M12 7v5l3 2" />
  </svg>
);

export const HistoryButton = () => {
  const { t } = useTranslation();
  const isOpen = useHistoryPanel((state) => state.open);
  const setHistoryOpen = useHistoryPanel((state) => state.setOpen);
  useCommands('bar-history', () => [
    {
      id: 'history',
      group: 'board',
      label: t('history.title'),
      keywords: t('commands.words.history'),
      run: () => {
        useTrashPanel.getState().setOpen(false);
        setHistoryOpen(true);
      },
    },
  ]);

  return (
    <button
      aria-label={t('history.title')}
      aria-pressed={isOpen}
      className={cn(
        'flex h-8 min-w-8 shrink-0 items-center justify-center gap-1.5 rounded-item px-2 text-sm',
        'transition-colors focus-visible:outline-2 focus-visible:outline-offset-2',
        'focus-visible:outline-accent',
        isOpen
          ? 'bg-accent/15 text-accent'
          : 'text-foreground-muted hover:bg-surface-muted hover:text-foreground',
      )}
      onClick={() => {
        if (!isOpen) useTrashPanel.getState().setOpen(false);
        setHistoryOpen(!isOpen);
      }}
      title={t('history.title')}
      type="button"
    >
      <HistoryGlyph />
      <span className="max-md:hidden">{t('history.title')}</span>
    </button>
  );
};
