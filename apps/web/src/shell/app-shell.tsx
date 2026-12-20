import type { BoardId, WorkspaceId } from '@moodynote/shared-types';
import { Menu, MenuItem, MenuSeparator, cn } from '@moodynote/ui';
import { useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, Outlet, useLocation, useMatch, useNavigate } from 'react-router';
import { useSession } from '../features/auth/session-store';
import { useSignOut } from '../features/auth/use-auth';
import { useBreadcrumb } from '../features/board/use-boards';
import {
  findActiveWorkspace,
  rememberWorkspace,
  useWorkspaces,
} from '../features/workspace/use-workspaces';
import { NotificationBell } from '../features/notifications/notification-bell';
import { useFollowStore } from '../features/board/follow-store';
import { HistoryButton } from '../features/board/history-button';
import { TrashButton } from '../features/board/trash-button';
import { BoardExportButton } from '../features/export/export-menu';
import { ShareButton, SharePanel } from '../features/share/share-panel';
import { BoardMenuButton } from '../features/board/phone/board-menu';
import { PresenceFaces, PresentButton } from '../features/board/presence-bar';
import { FavoriteStar } from '../features/workspace/favorite-star';
import { WorkspaceSwitcher } from '../features/workspace/workspace-switcher';
import { Avatar } from './avatar';
import { useBoardStatus } from './board-status-store';
import { MenuTriggerButton } from './menu-trigger';
import { RouteErrorBoundary } from './route-error-boundary';
import { ToastHost } from './toast';
import { Search } from '../features/search/search';
import { KeysPanel, useKeysPanel } from '../features/commands/keys-panel';
import { ShellCommands } from '../features/commands/shell-commands';

export const AppShell = () => {
  // A layout route gets no params from useParams, so the route is read with useMatch.
  const boardMatch = useMatch('/w/:workspaceId/b/:boardId');
  // The trailing splat also matches the bare /w/:workspaceId.
  const workspaceMatch = useMatch('/w/:workspaceId/*');
  const location = useLocation();

  const workspaceId = workspaceMatch?.params.workspaceId as WorkspaceId | undefined;
  const boardId = boardMatch?.params.boardId as BoardId | undefined;

  const workspaces = useWorkspaces();
  const barWorkspaceId = workspaceId ?? findActiveWorkspace(workspaces.data, undefined)?.id;

  useEffect(() => {
    if (workspaceId !== undefined) rememberWorkspace(workspaceId);
  }, [workspaceId]);

  useEffect(() => {
    if (boardId === undefined) useFollowStore.getState().leave();
  }, [boardId]);

  const screenRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (screenRef.current !== null) screenRef.current.scrollTop = 0;
  }, [location.pathname]);

  const isBoardGone = useBoardStatus((state) => state.isGone);
  const shownBoardId = isBoardGone ? undefined : boardId;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header
        className={cn(
          'sticky top-0 z-[var(--z-chrome)] flex h-14 shrink-0 items-center border-b border-border bg-bar',
          'px-2 max-sm:h-15 sm:gap-3 sm:px-3',
        )}
      >
        <div className={cn(BAR_GROUP_CLASSES, 'min-w-0')}>
          <WorkspaceSwitcher currentWorkspaceId={workspaceId} />
          <Path boardId={shownBoardId} workspaceId={workspaceId} />
          {shownBoardId !== undefined && workspaceId !== undefined && (
            <FavoriteStar
              boardId={shownBoardId}
              className="max-sm:hidden"
              workspaceId={workspaceId}
            />
          )}
        </div>
        {shownBoardId !== undefined && <BoardStatus />}
        <div className="flex-1" />
        <div className={cn(BAR_GROUP_CLASSES, 'shrink-0')}>
          <Search workspaceId={barWorkspaceId} />
        </div>
        {shownBoardId !== undefined && (
          <div className={cn(BAR_GROUP_CLASSES, 'shrink-0')}>
            {/* Hidden on a phone, not left out: their commands stay, and its menu runs them. */}
            <div className="contents max-sm:hidden">
              <HistoryButton />
              {workspaceId !== undefined && <TrashButton workspaceId={workspaceId} />}
              <BoardExportButton />
              {workspaceId !== undefined && <ShareButton workspaceId={workspaceId} />}
            </div>
            <PresentButton />
          </div>
        )}
        {shownBoardId !== undefined && <PresenceFaces />}
        <NotificationBell />
        {shownBoardId !== undefined && <BoardMenuButton className="sm:hidden" />}
        <AccountMenu />
      </header>
      {shownBoardId !== undefined && workspaceId !== undefined && (
        <SharePanel boardId={shownBoardId} workspaceId={workspaceId} />
      )}

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto" ref={screenRef}>
        <RouteErrorBoundary key={location.pathname}>
          <Outlet />
        </RouteErrorBoundary>
      </div>
      <ToastHost />
      <KeysPanel />
      <ShellCommands workspaceId={barWorkspaceId} />
    </div>
  );
};

const BAR_GROUP_CLASSES =
  'flex items-center sm:h-10 sm:gap-0.5 sm:rounded-group sm:bg-surface sm:p-1 sm:shadow-resting';

type Crumb = { id: string; title: string };

const CrumbSeparator = () => (
  <svg
    aria-hidden="true"
    className="size-3 shrink-0 text-border-strong"
    fill="none"
    stroke="currentColor"
    strokeLinecap="round"
    strokeWidth={1.5}
    viewBox="0 0 24 24"
  >
    <path d="m9 6 6 6-6 6" />
  </svg>
);

const MAX_UNTRUNCATED_CRUMBS = 3;
const CRUMBS_KEPT_WHEN_TRUNCATED = 2;

// null stands for the boards left out.
const truncateCrumbs = (crumbsBelowRoot: Crumb[]): (Crumb | null)[] =>
  crumbsBelowRoot.length <= MAX_UNTRUNCATED_CRUMBS
    ? crumbsBelowRoot
    : [null, ...crumbsBelowRoot.slice(-CRUMBS_KEPT_WHEN_TRUNCATED)];

const CRUMB_LINK_CLASSES = cn(
  'max-w-52 truncate rounded-item px-1.5 py-1 text-foreground-muted transition-colors',
  'hover:bg-surface-muted hover:text-foreground',
);
const CRUMB_TITLE_CLASSES = 'truncate px-1.5 font-display text-base max-sm:text-xl';

const Path = ({
  boardId,
  workspaceId,
}: {
  boardId: BoardId | undefined;
  workspaceId: WorkspaceId | undefined;
}) => {
  const { t } = useTranslation();
  const workspaces = useWorkspaces();
  const workspace = findActiveWorkspace(workspaces.data, workspaceId);
  const isAtRoot = workspace !== undefined && boardId === workspace.rootBoardId;
  const breadcrumb = useBreadcrumb(isAtRoot ? undefined : boardId);

  if (workspace === undefined) return null;

  const crumbsBelowRoot =
    boardId === undefined || isAtRoot ? [] : truncateCrumbs((breadcrumb.data ?? []).slice(1));

  return (
    <nav aria-label={t('workspace.path')} className="flex min-w-0 items-center gap-0.5 text-sm">
      {isAtRoot ? (
        <span aria-current="page" className={CRUMB_TITLE_CLASSES}>
          {workspace.name}
        </span>
      ) : (
        <Link
          className={cn(CRUMB_LINK_CLASSES, boardId !== undefined && 'max-sm:hidden')}
          to={`/w/${workspace.id}/b/${workspace.rootBoardId}`}
        >
          {workspace.name}
        </Link>
      )}

      {crumbsBelowRoot.map((crumb, position) => {
        const isLast = position === crumbsBelowRoot.length - 1;
        return (
          <span
            className={cn('flex min-w-0 items-center gap-0.5', !isLast && 'max-sm:hidden')}
            key={crumb?.id ?? `gap-${String(position)}`}
          >
            <span className="flex shrink-0 max-sm:hidden">
              <CrumbSeparator />
            </span>

            {crumb === null ? (
              <span className="px-1.5 text-foreground-muted">…</span>
            ) : isLast ? (
              <span aria-current="page" className={CRUMB_TITLE_CLASSES}>
                {crumb.title}
              </span>
            ) : (
              <Link className={CRUMB_LINK_CLASSES} to={`/w/${workspace.id}/b/${crumb.id}`}>
                {crumb.title}
              </Link>
            )}
          </span>
        );
      })}
    </nav>
  );
};

// Drawn inline: the icon library is a lazy chunk loaded only for the icon picker.
const MenuGlyph = ({ children }: { children: ReactNode }) => (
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

const ACCOUNT_GLYPH = (
  <MenuGlyph>
    <circle cx="12" cy="8" r="3.5" />
    <path d="M5 20c1.4-3.4 4-5 7-5s5.6 1.6 7 5" />
  </MenuGlyph>
);
const SETTINGS_GLYPH = (
  <MenuGlyph>
    <path d="M4 8h9" />
    <circle cx="17" cy="8" r="2.5" />
    <path d="M20 16h-9" />
    <circle cx="7" cy="16" r="2.5" />
  </MenuGlyph>
);
const KEYS_GLYPH = (
  <MenuGlyph>
    <rect height="12" rx="2" width="18" x="3" y="6" />
    <path d="M7 10h.01M10.5 10h.01M14 10h.01M17 10h.01M8 14h8" />
  </MenuGlyph>
);
const PRACTICE_GLYPH = (
  <MenuGlyph>
    <rect height="16" rx="3" strokeDasharray="3 3" width="16" x="4" y="4" />
  </MenuGlyph>
);
const ADMIN_GLYPH = (
  <MenuGlyph>
    <path d="M12 3.5 18.5 6v5c0 4.2-2.7 7.5-6.5 9.5-3.8-2-6.5-5.3-6.5-9.5V6z" />
  </MenuGlyph>
);
const SIGN_OUT_GLYPH = (
  <MenuGlyph>
    <path d="M10 4H5v16h5" />
    <path d="M9.5 12H19" />
    <path d="m16 8.5 3.5 3.5-3.5 3.5" />
  </MenuGlyph>
);

/** Saves happen at every keystroke, so only the failure and read-only notices are announced. */
const BoardStatus = () => {
  const { t } = useTranslation();
  const isSaving = useBoardStatus((state) => state.isSaving);
  const hasFailed = useBoardStatus((state) => state.hasFailed);
  const retry = useBoardStatus((state) => state.retry);
  const isReadOnly = useBoardStatus((state) => state.isReadOnly);

  const isSaveStateShown = !isReadOnly && !(hasFailed && !isSaving);

  return (
    <div className="flex shrink-0 items-center gap-1.5 px-1 text-xs text-foreground-muted max-sm:text-sm">
      <span aria-live="polite" className="flex items-center empty:hidden">
        {isReadOnly ? (
          <span title={t('board.viewOnlyHint')}>{t('board.viewOnly')}</span>
        ) : hasFailed && !isSaving ? (
          <span className="flex items-center gap-2 text-danger">
            {t('board.saveFailed')}
            <button
              className="underline transition-colors hover:no-underline"
              onClick={() => retry?.()}
              type="button"
            >
              {t('common.retry')}
            </button>
          </span>
        ) : null}
      </span>
      {isSaveStateShown && (
        <>
          <span
            aria-hidden
            className={cn(
              'size-1.5 shrink-0 rounded-full transition-colors max-sm:size-2',
              isSaving ? 'bg-foreground-muted' : 'bg-accent',
            )}
          />
          <span className="max-sm:sr-only">{isSaving ? t('board.saving') : t('common.saved')}</span>
        </>
      )}
    </div>
  );
};

const AccountMenu = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const user = useSession((state) => state.user);
  const signOut = useSignOut();

  const isAdmin = user?.globalRole === 'super_admin' || user?.globalRole === 'owner';

  return (
    <div className="shrink-0">
      <Menu
        align="end"
        trigger={
          <MenuTriggerButton
            aria-label={t('account.menuLabel', { name: user?.displayName ?? '' })}
            className="rounded-full p-1 max-sm:size-11 max-sm:justify-center"
            title={user?.displayName ?? undefined}
          >
            <Avatar
              className="size-7 text-xs max-sm:size-8 max-sm:text-sm"
              name={user?.displayName ?? '?'}
              url={user?.avatarUrl ?? null}
            />
          </MenuTriggerButton>
        }
      >
        <MenuItem icon={ACCOUNT_GLYPH} onSelect={() => void navigate('/account')}>
          {t('account.profile')}
        </MenuItem>
        <MenuItem icon={SETTINGS_GLYPH} onSelect={() => void navigate('/settings')}>
          {t('settings.title')}
        </MenuItem>
        <MenuItem icon={KEYS_GLYPH} onSelect={() => useKeysPanel.getState().setOpen(true)}>
          {t('keys.title')}
        </MenuItem>
        <MenuItem icon={PRACTICE_GLYPH} onSelect={() => void navigate('/practice')}>
          {t('practice.title')}
        </MenuItem>

        {isAdmin && (
          <>
            <MenuSeparator />
            <MenuItem icon={ADMIN_GLYPH} onSelect={() => void navigate('/admin')}>
              {t('admin.title')}
            </MenuItem>
          </>
        )}

        <MenuSeparator />
        <MenuItem icon={SIGN_OUT_GLYPH} muted onSelect={() => signOut.mutate()}>
          {t('auth.signOut')}
        </MenuItem>
      </Menu>
    </div>
  );
};
