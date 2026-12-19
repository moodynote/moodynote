import type { BoardShortcut, WorkspaceId } from '@moodynote/shared-types';
import {
  Menu,
  MenuChoice,
  MenuChoiceItem,
  MenuGroup,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  cn,
} from '@moodynote/ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { Chevron, MenuTriggerButton } from '../../shell/menu-trigger';
import { useSession } from '../auth/session-store';
import { iconForTitle, useIconSet } from '../board/board-icon';
import { useBoardPicture } from '../board/board-picture';
import { formatBoardLocation } from '../board/board-where';
import { IconGlyph } from '../board/canvas/icon-glyph';
import { KEYS } from '../commands/keys';
import { KeyCaps } from '../commands/keys-panel';
import { useSearchPanel } from '../search/search';
import { useShortcuts } from './use-shortcuts';
import { useWorkspaceAccess } from './use-workspace-access';
import { findActiveWorkspace, useWorkspaces } from './use-workspaces';
import { WorkspaceFace } from './workspace-face';

const TILE_ROW = 'h-10 items-center justify-start gap-2.5 py-0';
const TILE = 'size-[1.625rem] rounded-[0.4375rem]';
const LIFT_ON_HIGHLIGHT = 'transition-colors group-data-[highlighted]:bg-surface';

export const WorkspaceSwitcher = ({
  currentWorkspaceId,
}: {
  currentWorkspaceId: WorkspaceId | undefined;
}) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const workspaces = useWorkspaces();
  const globalRole = useSession((state) => state.user?.globalRole);
  const [isOpen, setIsOpen] = useState(false);

  const canCreate = globalRole === 'super_admin' || globalRole === 'owner';
  const currentWorkspace = findActiveWorkspace(workspaces.data, currentWorkspaceId);
  const people = useWorkspaceAccess(isOpen ? currentWorkspace?.id : undefined);

  const icons = useIconSet();
  const faceOf = (named: { icon: string | null; name: string }): string | null =>
    named.icon ?? (icons === null ? null : iconForTitle(named.name, icons));

  const shortcuts = useShortcuts();
  const starredWorkspaceIds = shortcuts.data?.favoriteWorkspaceIds ?? [];
  const orderedWorkspaces = [
    ...starredWorkspaceIds.flatMap(
      (id) => workspaces.data?.find((workspace) => workspace.id === id) ?? [],
    ),
    ...(workspaces.data ?? []).filter((workspace) => !starredWorkspaceIds.includes(workspace.id)),
  ];
  const favoriteBoards = shortcuts.data?.favoriteBoards ?? [];
  const recentBoards = (shortcuts.data?.recentBoards ?? []).filter(
    (board) =>
      !board.isRoot && !favoriteBoards.some((favorite) => favorite.boardId === board.boardId),
  );

  const renderBoardEntries = (boardShortcuts: BoardShortcut[]) =>
    boardShortcuts.map((board) => (
      <BoardEntry
        board={board}
        face={faceOf({ icon: board.icon, name: board.isRoot ? board.workspaceName : board.title })}
        key={board.boardId}
        onOpen={() => void navigate(`/w/${board.workspaceId}/b/${board.boardId}`)}
      />
    ));

  return (
    <Menu
      className="w-80 p-1.5"
      onOpenChange={setIsOpen}
      trigger={
        <MenuTriggerButton
          // An account named like the workspace would otherwise give both bar triggers one name.
          aria-label={t('workspace.switcherLabel', {
            name: currentWorkspace?.name ?? t('workspace.none'),
          })}
          className="group h-8 gap-0.5 pl-1 pr-1 max-sm:h-11 max-sm:min-w-11 max-sm:rounded-control"
          title={currentWorkspace?.name}
        >
          {currentWorkspace !== undefined ? (
            <WorkspaceFace
              className="size-6 max-sm:size-9 max-sm:rounded-[0.5625rem] max-sm:[&_svg]:size-5.5"
              icon={faceOf(currentWorkspace)}
              tint={currentWorkspace.iconColor}
            />
          ) : (
            <span className="px-1 text-sm text-foreground-muted">{t('workspace.none')}</span>
          )}
          <Chevron className="transition-transform group-data-[state=open]:rotate-180 max-sm:hidden" />
        </MenuTriggerButton>
      }
    >
      {currentWorkspace !== undefined && (
        <>
          <MenuItem
            className="group items-center py-2 pr-1.5"
            onSelect={() => void navigate(`/w/${currentWorkspace.id}/settings`)}
          >
            <WorkspaceFace
              className={cn('size-9 rounded-[0.5625rem]', LIFT_ON_HIGHLIGHT)}
              icon={faceOf(currentWorkspace)}
              tint={currentWorkspace.iconColor}
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-body font-semibold">
                {currentWorkspace.name}
              </span>
              <span className="block truncate text-xs text-foreground-muted">
                {people.data === undefined
                  ? t(`role.${currentWorkspace.role}`)
                  : t('workspace.roleAndPeople', {
                      role: t(`role.${currentWorkspace.role}`),
                      people: t('workspace.peopleCount', { count: people.data.length }),
                    })}
              </span>
            </span>
            <span
              className={cn(
                'grid size-8 shrink-0 place-items-center rounded-item bg-surface-muted',
                LIFT_ON_HIGHLIGHT,
              )}
            >
              <SettingsGlyph />
              <span className="sr-only">{t('workspace.settings')}</span>
            </span>
          </MenuItem>
          <MenuSeparator />
        </>
      )}

      <MenuLabel>{t('workspace.all')}</MenuLabel>
      <MenuChoice label={t('workspace.all')} value={currentWorkspace?.id}>
        {orderedWorkspaces.map((workspace) => (
          <MenuChoiceItem
            aside={t(`role.${workspace.role}`)}
            key={workspace.id}
            onSelect={() => void navigate(`/w/${workspace.id}`)}
            value={workspace.id}
          >
            <WorkspaceFace
              className={cn(TILE, LIFT_ON_HIGHLIGHT)}
              icon={faceOf(workspace)}
              tint={workspace.iconColor}
            />
            <span className="min-w-0 flex-1 truncate">{workspace.name}</span>
            {starredWorkspaceIds.includes(workspace.id) && (
              <StarMark label={t('workspace.starred')} />
            )}
          </MenuChoiceItem>
        ))}
      </MenuChoice>
      {canCreate && (
        <MenuItem className={TILE_ROW} muted onSelect={() => void navigate('/workspaces/new')}>
          <span
            aria-hidden
            className={cn(
              'grid shrink-0 place-items-center',
              'shadow-[inset_0_0_0_1.5px_var(--color-border-strong)]',
              TILE,
            )}
          >
            <svg
              className="size-3.5"
              fill="none"
              stroke="currentColor"
              strokeLinecap="round"
              strokeWidth={2}
              viewBox="0 0 24 24"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
          </span>
          {t('workspace.createNew')}
        </MenuItem>
      )}

      {favoriteBoards.length > 0 && (
        <>
          <MenuSeparator />
          <MenuLabel>{t('workspace.favorites')}</MenuLabel>
          <MenuGroup label={t('workspace.favorites')}>
            {renderBoardEntries(favoriteBoards)}
          </MenuGroup>
        </>
      )}

      {recentBoards.length > 0 && (
        <>
          <MenuSeparator />
          <MenuLabel>{t('workspace.recent')}</MenuLabel>
          <MenuGroup label={t('workspace.recent')}>{renderBoardEntries(recentBoards)}</MenuGroup>
        </>
      )}

      <MenuSeparator />
      <MenuItem
        className="items-center"
        muted
        // Deferred: the closing menu restores its focus and would take it from the search field.
        onSelect={() => window.setTimeout(() => useSearchPanel.getState().setOpen(true))}
      >
        {t('workspace.find')}
        <span className="max-sm:hidden">
          <KeyCaps keys={KEYS.palette} />
        </span>
      </MenuItem>
    </Menu>
  );
};

const BoardEntry = ({
  board,
  face,
  onOpen,
}: {
  board: BoardShortcut;
  face: string | null;
  onOpen: () => void;
}) => {
  const picture = useBoardPicture(board.boardId, board.thumbnailVersion);

  return (
    <MenuItem className="h-[2.875rem] items-center justify-start gap-2.5 py-0" onSelect={onOpen}>
      <span
        aria-hidden
        className={cn(
          'relative grid h-7 w-10 shrink-0 place-items-center overflow-hidden bg-canvas',
          'rounded-[0.3125rem] outline-1 -outline-offset-1 outline-border',
        )}
      >
        {picture.src !== null ? (
          <img
            alt=""
            className="absolute inset-0 size-full object-contain"
            draggable={false}
            onError={picture.onError}
            src={picture.src}
          />
        ) : (
          <IconGlyph className="size-4 text-foreground-muted" name={face} tint={board.iconColor} />
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate">{board.isRoot ? board.workspaceName : board.title}</span>
        {!board.isRoot && (
          <span className="block truncate text-xs text-foreground-muted">
            {formatBoardLocation(board.workspaceName, board.path)}
          </span>
        )}
      </span>
    </MenuItem>
  );
};

const StarMark = ({ label }: { label: string }) => (
  <svg
    aria-label={label}
    className="size-3.5 shrink-0 text-accent"
    fill="currentColor"
    role="img"
    viewBox="0 0 24 24"
  >
    <path d="M12 3.5l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z" />
  </svg>
);

const COG_RING = [
  'M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1',
  'a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1',
  'a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1',
  'a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1',
  'a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1',
  'a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1',
  'a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1',
  'a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1',
  'a1.7 1.7 0 0 0-1.5 1z',
].join('');

const SettingsGlyph = () => (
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
    <circle cx="12" cy="12" r="3" />
    <path d={COG_RING} />
  </svg>
);
