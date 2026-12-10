import {
  hasWorkspaceRole,
  type BoardId,
  type TrashedBoard,
  type WorkspaceId,
} from '@moodynote/shared-types';
import { Button, ConfirmDialog } from '@moodynote/ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { errorMessage } from '../../lib/error-message';
import { InlineLoading } from '../../shell/app-loading';
import {
  List,
  ListFind,
  ListRow,
  RowCheck,
  RowLine,
  RowName,
  RowPicture,
  SelectionAction,
  SelectionBar,
} from '../../shell/list';
import { EmptySlip, Page, PageHeader, PageSection } from '../../shell/page';
import { QueryError } from '../../shell/query-error';
import { iconForTitle, useIconSet } from '../board/board-icon';
import { useTrashedBoardPicture } from '../board/board-picture';
import { formatBoardLocation } from '../board/board-where';
import { IconGlyph } from '../board/canvas/icon-glyph';
import { useWorkspaces } from '../workspace/use-workspaces';
import { TrashCells, TrashLine } from './trash-row';
import { useBoardTrash, usePurgeBoards, useRestoreBoards } from './use-trash';

const TRASH_COLUMNS =
  'grid-cols-[1.75rem_4rem_minmax(0,1fr)_2rem] ' +
  'sm:grid-cols-[1.75rem_4rem_minmax(0,1fr)_9rem_6.5rem_2.5rem]';

const EMPTY_TRASH_BUTTON_CLASS =
  'text-[0.8125rem] font-semibold text-danger hover:bg-danger/10 hover:text-danger';

type PendingPurge = { boards: readonly TrashedBoard[]; isWholeTrash: boolean };

export const WorkspaceTrashScreen = () => {
  const { t } = useTranslation();
  const params = useParams<{ workspaceId: string }>();
  const workspaceId = params.workspaceId as WorkspaceId | undefined;
  const workspace = useWorkspaces().data?.find((entry) => entry.id === workspaceId);
  const boardTrash = useBoardTrash(workspaceId);
  const restore = useRestoreBoards(workspaceId);
  const purge = usePurgeBoards(workspaceId);
  const icons = useIconSet();
  const [search, setSearch] = useState('');
  const [ticked, setTicked] = useState<ReadonlySet<BoardId>>(new Set());
  const [purging, setPurging] = useState<PendingPurge | null>(null);

  const isOwner = workspace !== undefined && hasWorkspaceRole(workspace.role, 'owner');
  const trashedBoards = boardTrash.data ?? [];
  const query = search.trim().toLowerCase();
  const shownBoards =
    query === ''
      ? trashedBoards
      : trashedBoards.filter((board) =>
          [board.title, ...board.path, board.deletedBy?.name ?? ''].some((words) =>
            words.toLowerCase().includes(query),
          ),
        );
  // Ticked rows hidden by the search are left out on purpose.
  const chosenBoards = shownBoards.filter((board) => ticked.has(board.id));
  const [singleBoard] = purging?.boards.length === 1 ? purging.boards : [];

  const tick = (id: BoardId, isTicked: boolean) =>
    setTicked((current) => {
      const next = new Set(current);
      if (isTicked) next.add(id);
      else next.delete(id);
      return next;
    });
  const clear = () => setTicked(new Set());

  return (
    <Page>
      <PageHeader
        about={t('trash.boardsAbout')}
        action={
          trashedBoards.length > 0 && (
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              <ListFind onChange={setSearch} value={search} />
              {isOwner && (
                <Button
                  className={EMPTY_TRASH_BUTTON_CLASS}
                  onClick={() => setPurging({ boards: trashedBoards, isWholeTrash: true })}
                  size="sm"
                  variant="ghost"
                >
                  {t('trash.emptyTrash')}
                </Button>
              )}
            </div>
          )
        }
        count={boardTrash.data?.length}
        title={t('trash.title')}
      />
      <PageSection>
        {boardTrash.isPending && <InlineLoading />}
        {boardTrash.isError && (
          <QueryError error={boardTrash.error} onRetry={() => void boardTrash.refetch()} />
        )}
        {boardTrash.isSuccess && trashedBoards.length === 0 && (
          <EmptySlip>{t('trash.empty')}</EmptySlip>
        )}
        {trashedBoards.length > 0 && shownBoards.length === 0 && (
          <EmptySlip>{t('list.noneFound')}</EmptySlip>
        )}
        {shownBoards.length > 0 && (
          <List
            columnClasses={TRASH_COLUMNS}
            head={['', '', t('trash.board'), t('trash.deleted'), t('trash.goes'), '']}
            label={t('trash.title')}
          >
            {shownBoards.map((board) => (
              <TrashedBoardRow
                board={board}
                busy={restore.isPending}
                face={board.icon ?? (icons === null ? null : iconForTitle(board.title, icons))}
                key={board.id}
                onPurge={
                  isOwner ? () => setPurging({ boards: [board], isWholeTrash: false }) : undefined
                }
                onRestore={() => restore.mutate([board.id])}
                onTick={(isTicked) => tick(board.id, isTicked)}
                ticked={ticked.has(board.id)}
                where={formatBoardLocation(workspace?.name ?? '', board.path)}
                workspaceId={workspaceId}
              />
            ))}
          </List>
        )}
        {restore.error !== null && (
          <p className="mt-3 text-sm text-danger" role="alert">
            {errorMessage(restore.error, t)}
          </p>
        )}
      </PageSection>

      <SelectionBar count={chosenBoards.length} onClear={clear}>
        <SelectionAction
          disabled={restore.isPending}
          onClick={() =>
            restore.mutate(
              chosenBoards.map((board) => board.id),
              { onSuccess: clear },
            )
          }
        >
          {t('trash.restore')}
        </SelectionAction>
        {isOwner && (
          <SelectionAction
            danger
            onClick={() => setPurging({ boards: chosenBoards, isWholeTrash: false })}
          >
            {t('trash.purge')}
          </SelectionAction>
        )}
      </SelectionBar>

      {purging !== null && (
        <ConfirmDialog
          cancelLabel={t('common.cancel')}
          confirmLabel={purging.isWholeTrash ? t('trash.emptyTrash') : t('trash.purge')}
          description={
            <>
              {singleBoard !== undefined
                ? t('trash.purgeBoardWarning')
                : t('trash.purgeManyWarning')}
              {purge.error !== null && (
                <span className="mt-3 block text-danger">{errorMessage(purge.error, t)}</span>
              )}
            </>
          }
          onConfirm={() =>
            purge.mutate(
              purging.boards.map((board) => board.id),
              {
                onSuccess: () => {
                  setPurging(null);
                  clear();
                },
              },
            )
          }
          onOpenChange={(open) => {
            if (!open) {
              purge.reset();
              setPurging(null);
            }
          }}
          open
          pending={purge.isPending}
          title={
            singleBoard !== undefined
              ? t('trash.purgeTitle', { name: singleBoard.title })
              : t('trash.purgeManyTitle', { count: purging.boards.length })
          }
        />
      )}
    </Page>
  );
};

const TrashedPicture = ({
  board,
  workspaceId,
  face,
}: {
  board: TrashedBoard;
  workspaceId: WorkspaceId | undefined;
  face: string | null;
}) => {
  const picture = useTrashedBoardPicture(workspaceId, board.id, board.thumbnailVersion);

  return (
    <RowPicture>
      {picture.src !== null ? (
        <img
          alt=""
          className="absolute inset-0 size-full object-contain"
          draggable={false}
          onError={picture.onError}
          src={picture.src}
        />
      ) : (
        <IconGlyph className="size-5 text-foreground-muted" name={face} tint={board.iconColor} />
      )}
    </RowPicture>
  );
};

const TrashedBoardRow = ({
  board,
  workspaceId,
  face,
  where,
  ticked,
  busy,
  onTick,
  onRestore,
  onPurge,
}: {
  board: TrashedBoard;
  workspaceId: WorkspaceId | undefined;
  face: string | null;
  where: string;
  ticked: boolean;
  busy: boolean;
  onTick: (isTicked: boolean) => void;
  onRestore: () => void;
  onPurge: (() => void) | undefined;
}) => {
  const { t } = useTranslation();

  return (
    <ListRow selected={ticked}>
      <RowCheck
        checked={ticked}
        label={t('list.select', { name: board.title })}
        onChange={onTick}
      />
      <TrashedPicture board={board} face={face} workspaceId={workspaceId} />
      <RowName
        aside={board.boardCount > 1 ? t('trash.boards', { count: board.boardCount }) : undefined}
        name={board.title}
      >
        <RowLine>{where}</RowLine>
        <TrashLine thing={board} />
      </RowName>
      <TrashCells
        busy={busy}
        name={board.title}
        onPurge={onPurge}
        onRestore={onRestore}
        thing={board}
      />
    </ListRow>
  );
};
