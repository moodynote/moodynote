import { hasWorkspaceRole, type WorkspaceId } from '@moodynote/shared-types';
import { cn } from '@moodynote/ui';
import { useTranslation } from 'react-i18next';
import { useCommands } from '../commands/commands';
import { useWorkspaces } from '../workspace/use-workspaces';
import { useTrashPanel } from './use-card-trash';

export const TrashGlyph = () => (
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
    <path d="M5 7h14M10 7V5h4v2" />
    <path d="M7 7l1 12a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1l1-12" />
    <path d="M10.5 11v5M13.5 11v5" />
  </svg>
);

export const TrashButton = ({ workspaceId }: { workspaceId: WorkspaceId }) => {
  const { t } = useTranslation();
  const isOpen = useTrashPanel((state) => state.open);
  const setOpen = useTrashPanel((state) => state.setOpen);
  const role = useWorkspaces().data?.find((entry) => entry.id === workspaceId)?.role;
  const canEdit = role !== undefined && hasWorkspaceRole(role, 'editor');
  useCommands('bar-trash', () =>
    canEdit
      ? [
          {
            id: 'trash',
            group: 'board',
            label: t('trash.title'),
            keywords: t('commands.words.trash'),
            run: () => setOpen(true),
          },
        ]
      : [],
  );

  if (!canEdit) return null;

  return (
    <button
      aria-label={t('trash.title')}
      aria-pressed={isOpen}
      className={cn(
        'flex h-8 min-w-8 shrink-0 items-center justify-center gap-1.5 rounded-item px-2 text-sm',
        'transition-colors focus-visible:outline-2 focus-visible:outline-offset-2',
        'focus-visible:outline-accent',
        isOpen
          ? 'bg-accent/15 text-accent'
          : 'text-foreground-muted hover:bg-surface-muted hover:text-foreground',
      )}
      onClick={() => setOpen(!isOpen)}
      title={t('trash.title')}
      type="button"
    >
      <TrashGlyph />
      <span className="max-md:hidden">{t('trash.title')}</span>
    </button>
  );
};
