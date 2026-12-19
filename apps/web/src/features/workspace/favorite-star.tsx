import type { BoardId, WorkspaceId } from '@moodynote/shared-types';
import { cn } from '@moodynote/ui';
import { useTranslation } from 'react-i18next';
import { useShortcuts, useToggleFavorite } from './use-shortcuts';
import { useWorkspaces } from './use-workspaces';

export const FavoriteStar = ({
  boardId,
  workspaceId,
  className,
}: {
  boardId: BoardId;
  workspaceId: WorkspaceId;
  className?: string;
}) => {
  const { t } = useTranslation();
  const workspaces = useWorkspaces();
  const shortcuts = useShortcuts();
  const toggle = useToggleFavorite();

  const workspace = workspaces.data?.find((entry) => entry.id === workspaceId);
  if (workspace === undefined || shortcuts.data === undefined) return null;

  const isRoot = workspace.rootBoardId === boardId;
  const isStarred = isRoot
    ? shortcuts.data.favoriteWorkspaceIds.includes(workspaceId)
    : shortcuts.data.favoriteBoards.some((board) => board.boardId === boardId);
  const isShownStarred = toggle.isPending ? (toggle.variables?.favorite ?? isStarred) : isStarred;

  return (
    <button
      aria-label={isShownStarred ? t('workspace.unstar') : t('workspace.star')}
      aria-pressed={isShownStarred}
      className={cn(
        'flex size-8 shrink-0 items-center justify-center rounded-item transition-colors',
        'hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2',
        'focus-visible:outline-accent',
        isShownStarred ? 'text-accent' : 'text-foreground-muted hover:text-foreground',
        className,
      )}
      onClick={() =>
        toggle.mutate({
          target: isRoot ? { workspaceId } : { boardId },
          favorite: !isShownStarred,
        })
      }
      title={isShownStarred ? t('workspace.unstar') : t('workspace.star')}
      type="button"
    >
      <svg
        aria-hidden="true"
        className="size-4"
        fill={isShownStarred ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeLinejoin="round"
        strokeWidth={1.5}
        viewBox="0 0 24 24"
      >
        <path d="M12 3.5l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z" />
      </svg>
    </button>
  );
};
