import type { WorkspaceId } from '@moodynote/shared-types';
import { Menu, MenuItem, cn } from '@moodynote/ui';
import { useEffect, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, Outlet, matchPath, useLocation, useMatch, useNavigate } from 'react-router';
import { useInstanceSettings } from '../features/admin/use-admin';
import { useSession } from '../features/auth/session-store';
import { useShortcuts } from '../features/workspace/use-shortcuts';
import {
  useWorkspaceAccess,
  useWorkspaceGroupAccess,
} from '../features/workspace/use-workspace-access';
import { findActiveWorkspace, useWorkspaces } from '../features/workspace/use-workspaces';
import { Chevron } from './menu-trigger';

export const SettingsLayout = () => (
  <div
    className={cn(
      'mx-auto flex w-full max-w-6xl flex-col gap-7 px-4 py-6 sm:px-6 sm:py-8',
      'lg:flex-row lg:items-start lg:gap-12 lg:py-10',
    )}
  >
    <SettingsNav />
    <main className="min-w-0 flex-1 [--color-field:var(--color-surface)] lg:max-w-3xl">
      <Outlet />
    </main>
  </div>
);

const Glyph = ({ children }: { children: ReactNode }) => (
  <svg
    aria-hidden="true"
    className="size-4 shrink-0"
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

const PAGE_GLYPHS = {
  audit: (
    <Glyph>
      <path d="M8 4h8a2 2 0 0 1 2 2v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V6a2 2 0 0 1 2-2z" />
      <path d="M9 9h6M9 13h6M9 17h3" />
    </Glyph>
  ),
  trash: (
    <Glyph>
      <path d="M5 7h14M10 7V5h4v2" />
      <path d="M7 7l1 12a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1l1-12" />
      <path d="M10.5 11v5M13.5 11v5" />
    </Glyph>
  ),
  templates: (
    <Glyph>
      <rect height="16" rx="2" width="18" x="3" y="4" />
      <path d="M10 4v16M10 12h11" />
    </Glyph>
  ),
  webhooks: (
    <Glyph>
      <path d="M14 5h5v5M19 5l-8 8" />
      <path d="M17 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h4" />
    </Glyph>
  ),
  shares: (
    <Glyph>
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
    </Glyph>
  ),
  account: (
    <Glyph>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20c1.4-3.4 4-5 7-5s5.6 1.6 7 5" />
    </Glyph>
  ),
  preferences: (
    <Glyph>
      <path d="M4 8h9" />
      <circle cx="17" cy="8" r="2.5" />
      <path d="M20 16h-9" />
      <circle cx="7" cy="16" r="2.5" />
    </Glyph>
  ),
  keys: (
    <Glyph>
      <circle cx="7" cy="12" r="3.5" />
      <path d="M10.5 12H21M17 12v3M20.5 12v2.5" />
    </Glyph>
  ),
  data: (
    <Glyph>
      <ellipse cx="12" cy="6.5" rx="7" ry="2.5" />
      <path d="M5 6.5v11c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-11" />
      <path d="M5 12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5" />
    </Glyph>
  ),
  general: (
    <Glyph>
      <rect height="14" rx="2" width="16" x="4" y="5" />
      <path d="M4 10h16" />
    </Glyph>
  ),
  people: (
    <Glyph>
      <circle cx="9" cy="8.5" r="3" />
      <path d="M3.5 19c.9-3 3-4.5 5.5-4.5s4.6 1.5 5.5 4.5" />
      <path d="M16 11a2.5 2.5 0 1 0 0-5M17 14.5c2 .3 3.4 1.8 4 4.5" />
    </Glyph>
  ),
  groups: (
    <Glyph>
      <circle cx="7" cy="7" r="2.5" />
      <circle cx="17" cy="7" r="2.5" />
      <circle cx="12" cy="17" r="2.5" />
    </Glyph>
  ),
  users: (
    <Glyph>
      <circle cx="10" cy="8" r="3.5" />
      <path d="M3 20c1.2-3.3 3.8-5 7-5 1.4 0 2.6.3 3.7.9M18 14v6M15 17h6" />
    </Glyph>
  ),
  signIn: (
    <Glyph>
      <circle cx="8" cy="14" r="3.5" />
      <path d="M11 12.5l8-6M16 9l2 2M18 7.5l1.5 1.5" />
    </Glyph>
  ),
  email: (
    <Glyph>
      <rect height="12" rx="2" width="17" x="3.5" y="6" />
      <path d="m4 7 8 6 8-6" />
    </Glyph>
  ),
  history: (
    <Glyph>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 8v4l3 2" />
    </Glyph>
  ),
} as const;

type PageEntry = {
  to: string;
  end?: boolean;
  glyph: ReactNode;
  name: string;
  count?: number | undefined;
  pendingLabel?: string | undefined;
};

type Scope = 'you' | 'workspace' | 'instance';

type ScopeEntry = { scope: Scope; name: string; to: string; pendingLabel?: string | undefined };

// Module level, as the nav remounts at every change of address.
const lastPathByScope: Partial<Record<Scope, string>> = {};

const scopeOf = (pathname: string): Scope =>
  pathname.startsWith('/admin') ? 'instance' : pathname.startsWith('/w/') ? 'workspace' : 'you';

const PendingDot = ({ label }: { label: string }) => (
  <span aria-label={label} className="size-[7px] shrink-0 rounded-full bg-accent" role="img" />
);

const PageLink = ({ page }: { page: PageEntry }) => (
  <NavLink
    className={({ isActive }) =>
      cn(
        'relative flex h-9 shrink-0 items-center gap-2.5 rounded-item px-2.5 text-sm text-foreground',
        'transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        isActive
          ? 'font-semibold before:absolute before:-left-2 before:top-1/2 before:size-1.5 before:-translate-y-1/2 before:rounded-full before:bg-accent [&>svg]:text-accent'
          : 'hover:bg-surface-muted',
      )
    }
    end={page.end ?? false}
    to={page.to}
  >
    {page.glyph}
    <span className="flex flex-1 items-center gap-2 whitespace-nowrap">
      {page.name}
      {page.pendingLabel !== undefined && <PendingDot label={page.pendingLabel} />}
    </span>
    {page.count !== undefined && (
      <span className="text-xs font-normal tabular-nums text-foreground-muted">{page.count}</span>
    )}
  </NavLink>
);

const ScopeSwitch = ({ scopes, current }: { scopes: ScopeEntry[]; current: Scope }) => {
  const { t } = useTranslation();
  return (
    <div
      aria-label={t('settingsNav.scope')}
      className="flex gap-0.5 rounded-group bg-surface-muted p-[3px] sm:max-w-sm lg:max-w-none"
      role="group"
    >
      {scopes.map((entry) => (
        <Link
          aria-current={entry.scope === current ? 'true' : undefined}
          className={cn(
            'flex h-9 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-tool px-3',
            'text-sm transition-colors lg:h-8 lg:text-[0.8125rem]',
            'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
            entry.scope !== 'workspace' && 'lg:flex-none',
            entry.scope === current ? 'bg-surface shadow-resting' : 'hover:bg-surface/60',
          )}
          key={entry.scope}
          title={entry.scope === 'workspace' ? entry.name : undefined}
          to={entry.to}
        >
          <span
            className={cn(
              'grid min-w-0 after:invisible after:col-start-1 after:row-start-1 after:truncate',
              'after:font-semibold after:content-[attr(data-name)]',
            )}
            data-name={entry.name}
          >
            <span
              className={cn(
                'col-start-1 row-start-1 truncate',
                entry.scope === current && 'font-semibold',
              )}
            >
              {entry.name}
            </span>
          </span>
          {entry.pendingLabel !== undefined && <PendingDot label={entry.pendingLabel} />}
        </Link>
      ))}
    </div>
  );
};

const PagesMenu = ({ pages, current }: { pages: PageEntry[]; current: PageEntry | undefined }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  if (current === undefined) return null;

  return (
    <div className="sm:max-w-sm lg:hidden">
      <Menu
        className="w-(--radix-dropdown-menu-trigger-width)"
        trigger={
          <button
            aria-label={t('list.valued', { label: t('settingsNav.page'), value: current.name })}
            className={cn(
              'flex h-11 w-full items-center gap-2.5 rounded-control bg-surface px-3.5 text-body',
              'shadow-resting transition-shadow data-[state=open]:shadow-raised',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
              '[&>svg:first-child]:text-accent',
            )}
            type="button"
          >
            {current.glyph}
            <span className="flex min-w-0 flex-1 items-center gap-2">
              <span className="truncate">{current.name}</span>
              {current.pendingLabel !== undefined && <PendingDot label={current.pendingLabel} />}
            </span>
            <Chevron />
          </button>
        }
      >
        {pages.map((page) => (
          <MenuItem
            active={page === current}
            icon={page.glyph}
            key={page.to}
            onSelect={() => void navigate(page.to)}
          >
            <span className="flex items-center gap-2">
              {page.name}
              {page.pendingLabel !== undefined && <PendingDot label={page.pendingLabel} />}
            </span>
          </MenuItem>
        ))}
      </Menu>
    </div>
  );
};

const SettingsNav = () => {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const workspaceMatch = useMatch('/w/:workspaceId/*');
  const routeWorkspaceId = workspaceMatch?.params.workspaceId as WorkspaceId | undefined;
  const scope = scopeOf(pathname);

  const workspaces = useWorkspaces();
  const workspace = findActiveWorkspace(workspaces.data, routeWorkspaceId);

  const access = useWorkspaceAccess(workspace?.id);
  const groups = useWorkspaceGroupAccess(workspace?.id);
  const shortcuts = useShortcuts();

  const globalRole = useSession((state) => state.user?.globalRole);
  const isAdmin = globalRole === 'super_admin' || globalRole === 'owner';
  const instanceSettings = useInstanceSettings({ enabled: isAdmin });
  const emailPendingLabel =
    instanceSettings.data?.emailPostponed === true ? t('setup.notSetUp') : undefined;

  const lastBoard = shortcuts.data?.recentBoards.find(
    (board) => board.workspaceId === workspace?.id,
  );
  const backPath =
    workspace === undefined
      ? '/'
      : lastBoard === undefined
        ? `/w/${workspace.id}`
        : `/w/${workspace.id}/b/${lastBoard.boardId}`;

  const pages: Record<Scope, PageEntry[]> = {
    you: [
      { to: '/account', end: true, glyph: PAGE_GLYPHS.account, name: t('account.profile') },
      { to: '/settings', glyph: PAGE_GLYPHS.preferences, name: t('settings.title') },
      { to: '/account/keys', glyph: PAGE_GLYPHS.keys, name: t('apiKeys.title') },
      { to: '/account/data', glyph: PAGE_GLYPHS.data, name: t('account.dataTitle') },
    ],
    workspace:
      workspace === undefined
        ? []
        : [
            {
              to: `/w/${workspace.id}/settings`,
              end: true,
              glyph: PAGE_GLYPHS.general,
              name: t('settingsNav.general'),
            },
            {
              to: `/w/${workspace.id}/settings/people`,
              glyph: PAGE_GLYPHS.people,
              name: t('workspace.people'),
              count: access.data?.length,
            },
            {
              to: `/w/${workspace.id}/settings/groups`,
              glyph: PAGE_GLYPHS.groups,
              name: t('workspace.groups'),
              count: groups.data?.length,
            },
            {
              to: `/w/${workspace.id}/settings/shares`,
              glyph: PAGE_GLYPHS.shares,
              name: t('share.settingsTitle'),
            },
            {
              to: `/w/${workspace.id}/settings/trash`,
              glyph: PAGE_GLYPHS.trash,
              name: t('trash.title'),
            },
            ...(workspace.role === 'owner' || workspace.role === 'editor'
              ? [
                  {
                    to: `/w/${workspace.id}/settings/templates`,
                    glyph: PAGE_GLYPHS.templates,
                    name: t('templates.title'),
                  },
                ]
              : []),
            ...(workspace.role === 'owner'
              ? [
                  {
                    to: `/w/${workspace.id}/settings/webhooks`,
                    glyph: PAGE_GLYPHS.webhooks,
                    name: t('webhooks.title'),
                  },
                ]
              : []),
          ],
    instance: isAdmin
      ? [
          { to: '/admin/users', glyph: PAGE_GLYPHS.users, name: t('admin.users') },
          { to: '/admin/groups', glyph: PAGE_GLYPHS.groups, name: t('admin.groups') },
          { to: '/admin/general', glyph: PAGE_GLYPHS.general, name: t('settingsNav.general') },
          { to: '/admin/sign-in', glyph: PAGE_GLYPHS.signIn, name: t('admin.signIn') },
          {
            to: '/admin/email',
            glyph: PAGE_GLYPHS.email,
            name: t('adminEmail.title'),
            pendingLabel: emailPendingLabel,
          },
          { to: '/admin/history', glyph: PAGE_GLYPHS.history, name: t('adminHistory.title') },
          { to: '/admin/trash', glyph: PAGE_GLYPHS.trash, name: t('trash.title') },
          { to: '/admin/audit', glyph: PAGE_GLYPHS.audit, name: t('audit.title') },
        ]
      : [],
  };

  const pageMatchesPath = (page: PageEntry, path: string): boolean =>
    matchPath({ path: page.to, end: page.end ?? false }, path) !== null;

  useEffect(() => {
    lastPathByScope[scope] = pathname;
  }, [scope, pathname]);
  const pathOpenedBy = (targetScope: Scope, firstPath: string): string => {
    if (targetScope === scope) return pathname;
    const lastPath = lastPathByScope[targetScope];
    return lastPath !== undefined &&
      pages[targetScope].some((page) => pageMatchesPath(page, lastPath))
      ? lastPath
      : firstPath;
  };

  const scopes: ScopeEntry[] = [
    { scope: 'you', name: t('settingsNav.you'), to: pathOpenedBy('you', '/account') },
    ...(workspace === undefined
      ? []
      : [
          {
            scope: 'workspace' as const,
            name: workspace.name,
            to: pathOpenedBy('workspace', `/w/${workspace.id}/settings`),
          },
        ]),
    ...(isAdmin
      ? [
          {
            scope: 'instance' as const,
            name: t('settingsNav.instance'),
            to: pathOpenedBy('instance', '/admin/users'),
            pendingLabel: emailPendingLabel,
          },
        ]
      : []),
  ];

  const scopePages = pages[scope];
  const currentPage = scopePages.find((page) => pageMatchesPath(page, pathname));

  return (
    <nav
      aria-label={t('settingsNav.label')}
      className="flex flex-col lg:sticky lg:top-0 lg:w-58 lg:shrink-0"
    >
      <Link
        className={cn(
          'flex h-9 shrink-0 items-center gap-1.5 self-start whitespace-nowrap rounded-item pl-1.5 pr-3',
          'text-sm text-foreground-muted transition-colors hover:bg-surface-muted hover:text-foreground',
          'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
        )}
        to={backPath}
      >
        <Glyph>
          <path d="m15 6-6 6 6 6" />
        </Glyph>
        {t('settingsNav.back')}
      </Link>

      {(scopes.length > 1 || workspaces.isPending) && (
        <div className="mt-4 lg:mt-6">
          <ScopeSwitch current={scope} scopes={scopes} />
        </div>
      )}

      <div className="mt-2.5 lg:hidden">
        <PagesMenu current={currentPage} pages={scopePages} />
      </div>
      <ul className="mt-5 hidden flex-col gap-0.5 lg:flex">
        {scopePages.map((page) => (
          <li key={page.to}>
            <PageLink page={page} />
          </li>
        ))}
      </ul>
    </nav>
  );
};
