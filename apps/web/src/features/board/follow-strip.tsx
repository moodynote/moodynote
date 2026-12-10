import type { BoardId, WorkspaceId } from '@moodynote/shared-types';
import { Button } from '@moodynote/ui';
import { useTranslation } from 'react-i18next';
import { useWorkspaceAccess } from '../workspace/use-workspace-access';
import { NOT_FOLLOWING } from './follow';
import { useFollowStore } from './follow-store';
import { useBoards } from './use-boards';

export const FollowStrip = ({
  workspaceId,
  boardId,
}: {
  workspaceId: WorkspaceId | undefined;
  boardId: BoardId | undefined;
}) => {
  const { t } = useTranslation();
  const follow = useFollowStore((state) => state.follow);
  const people = useFollowStore((state) => state.people);
  const setFollowState = useFollowStore((state) => state.set);
  const members = useWorkspaceAccess(follow.kind === 'none' ? undefined : workspaceId);
  const boards = useBoards(follow.kind === 'invited' ? workspaceId : undefined);

  if (follow.kind === 'none') return null;

  const name =
    people.find((person) => person.id === follow.userId)?.name ??
    members.data?.find((member) => member.userId === follow.userId)?.displayName ??
    t('follow.someone');

  const otherBoardTitle =
    follow.kind === 'invited' && follow.boardId !== boardId
      ? (boards.data?.find((board) => board.id === follow.boardId)?.title ?? null)
      : null;

  const text =
    follow.kind === 'following'
      ? t('follow.following', { name })
      : follow.kind === 'paused'
        ? t('follow.paused', { name })
        : otherBoardTitle === null
          ? t('follow.presenting', { name })
          : t('follow.presentingOn', { name, board: otherBoardTitle });

  return (
    <div
      className="pointer-events-auto absolute left-1/2 top-3 z-[var(--z-chrome)] flex -translate-x-1/2 items-center gap-3 animate-toolbar-in rounded-full bg-surface py-1.5 pl-4 pr-1.5 text-sm shadow-floating"
      role="status"
    >
      <span className="max-w-72 truncate">{text}</span>
      {follow.kind === 'following' && (
        <Button onClick={() => setFollowState({ follow: NOT_FOLLOWING })} size="sm" variant="ghost">
          {t('follow.stop')}
        </Button>
      )}
      {follow.kind === 'paused' && (
        <>
          <Button
            onClick={() => setFollowState({ follow: { ...follow, kind: 'following' } })}
            size="sm"
            variant="secondary"
          >
            {t('follow.again')}
          </Button>
          <Button
            onClick={() => setFollowState({ follow: NOT_FOLLOWING })}
            size="sm"
            variant="ghost"
          >
            {t('follow.dismiss')}
          </Button>
        </>
      )}
      {follow.kind === 'invited' && (
        <>
          <Button
            onClick={() =>
              setFollowState({
                follow: { kind: 'following', userId: follow.userId, startedByPresentation: true },
                goTo: follow.boardId,
              })
            }
            size="sm"
            variant="secondary"
          >
            {t('follow.join')}
          </Button>
          <Button
            onClick={() =>
              setFollowState({ follow: NOT_FOLLOWING, declinedPresenterId: follow.userId })
            }
            size="sm"
            variant="ghost"
          >
            {t('follow.dismiss')}
          </Button>
        </>
      )}
    </div>
  );
};
