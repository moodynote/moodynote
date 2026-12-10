import { inviteTokenOf, shareTokenOf } from '@moodynote/shared-types';
import { Button } from '@moodynote/ui';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import {
  BrowserRouter,
  Link,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router';
import { ApiKeysScreen } from './features/account/api-keys-screen';
import { DataScreen } from './features/account/data-screen';
import { ProfileScreen } from './features/account/profile-screen';
import { AdminGroupsScreen } from './features/admin/admin-groups-screen';
import { AdminAuditScreen } from './features/admin/admin-audit-screen';
import { AdminTrashScreen } from './features/admin/admin-trash-screen';
import {
  AdminEmailScreen,
  AdminGeneralScreen,
  AdminHistoryScreen,
  AdminSignInScreen,
} from './features/admin/admin-instance-screen';
import { SharedBoardScreen } from './features/share/shared-board-screen';
import { WorkspaceSharesScreen } from './features/share/workspace-shares-screen';
import { WebhooksScreen } from './features/webhooks/webhooks-screen';
import { TemplatesScreen } from './features/templates/templates-screen';
import { WorkspaceTrashScreen } from './features/trash/workspace-trash-screen';
import { AdminUsersScreen } from './features/admin/admin-users-screen';
import { SettingsScreen } from './features/settings/settings-screen';
import { InviteScreen } from './features/auth/invite-screen';
import { SetupGate } from './features/auth/setup-screen';
import { refreshSession } from './features/auth/refresh';
import { useSession } from './features/auth/session-store';
import { SignInScreen } from './features/auth/sign-in-screen';
import { WelcomeGate } from './features/auth/you-screen';
import { PracticeWall } from './features/practice/practice-wall';
import { BoardCanvasScreen } from './features/board/board-canvas-screen';
import { findPreferredWorkspace, useWorkspaces } from './features/workspace/use-workspaces';
import { WorkspaceCreateScreen } from './features/workspace/workspace-create-screen';
import {
  WorkspaceGeneralScreen,
  WorkspaceGroupsScreen,
  WorkspacePeopleScreen,
} from './features/workspace/workspace-settings-screen';
import { AppLoading } from './shell/app-loading';
import { AppShell } from './shell/app-shell';
import { Notice } from './shell/notice';
import { FullScreenQueryError } from './shell/query-error';
import { SettingsLayout } from './shell/settings-layout';

export const App = () => {
  const isSessionRestored = useSession((state) => state.isRestored);
  const user = useSession((state) => state.user);

  // The access token lives only in memory, so every start refreshes it from the httpOnly cookie.
  useEffect(() => {
    void refreshSession();
  }, []);

  // A shared board needs no session, so it renders before the session is restored.
  const shareToken = shareTokenOf(window.location.pathname);
  if (shareToken !== null) return <SharedBoardScreen token={shareToken} />;

  if (!isSessionRestored) return <AppLoading />;

  const inviteToken = inviteTokenOf(window.location.pathname);
  if (inviteToken !== null) return <InviteScreen token={inviteToken} />;

  if (user === null) {
    return <SignInScreen />;
  }

  const isAdmin = user.globalRole === 'super_admin' || user.globalRole === 'owner';
  return (
    <SetupGate isAdmin={isAdmin}>
      <WelcomeGate isAdmin={isAdmin}>
        <SignedIn />
      </WelcomeGate>
    </SetupGate>
  );
};

const SignedIn = () => {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<PracticeAgain />} path="practice" />
        <Route element={<AppShell />}>
          <Route element={<WorkspaceCreateScreen />} path="workspaces/new" />
          <Route element={<Landing />} index />
          <Route element={<WorkspaceRoot />} path="w/:workspaceId" />
          <Route element={<BoardCanvasScreen />} path="w/:workspaceId/b/:boardId" />
          <Route element={<SettingsLayout />}>
            <Route element={<ProfileScreen />} path="account" />
            <Route element={<ApiKeysScreen />} path="account/keys" />
            <Route element={<DataScreen />} path="account/data" />
            <Route element={<SettingsScreen />} path="settings" />
            <Route element={<WorkspaceGeneralScreen />} path="w/:workspaceId/settings" />
            <Route element={<WorkspacePeopleScreen />} path="w/:workspaceId/settings/people" />
            <Route element={<WorkspaceGroupsScreen />} path="w/:workspaceId/settings/groups" />
            <Route element={<WorkspaceSharesScreen />} path="w/:workspaceId/settings/shares" />
            <Route element={<WorkspaceTrashScreen />} path="w/:workspaceId/settings/trash" />
            <Route element={<TemplatesScreen />} path="w/:workspaceId/settings/templates" />
            <Route element={<WebhooksScreen />} path="w/:workspaceId/settings/webhooks" />
            <Route element={<Navigate replace to="/admin/users" />} path="admin" />
            <Route element={<AdminUsersScreen />} path="admin/users" />
            <Route element={<AdminGroupsScreen />} path="admin/groups" />
            <Route element={<AdminGeneralScreen />} path="admin/general" />
            <Route element={<AdminSignInScreen />} path="admin/sign-in" />
            <Route element={<AdminEmailScreen />} path="admin/email" />
            <Route element={<AdminHistoryScreen />} path="admin/history" />
            <Route element={<Navigate replace to="/admin/general" />} path="admin/instance" />
            <Route element={<AdminAuditScreen />} path="admin/audit" />
            <Route element={<AdminTrashScreen />} path="admin/trash" />
          </Route>
          <Route element={<NotFound />} path="*" />
        </Route>
      </Routes>
    </BrowserRouter>
  );
};

const PracticeAgain = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const goBack = () => {
    // React Router keys the first location 'default': there is no history behind it.
    if (location.key === 'default') void navigate('/', { replace: true });
    else void navigate(-1);
  };
  return <PracticeWall onDone={goBack} />;
};

const Landing = () => {
  const workspaces = useWorkspaces();

  if (workspaces.isPending) return <AppLoading />;
  if (workspaces.isError) {
    return (
      <FullScreenQueryError error={workspaces.error} onRetry={() => void workspaces.refetch()} />
    );
  }

  const target = findPreferredWorkspace(workspaces.data);
  if (target === null) return <Navigate replace to="/workspaces/new" />;

  return <Navigate replace to={`/w/${target.id}`} />;
};

const WorkspaceRoot = () => {
  const params = useParams<{ workspaceId: string }>();
  const workspaces = useWorkspaces();

  if (workspaces.isPending) return <AppLoading />;
  if (workspaces.isError) {
    return (
      <FullScreenQueryError error={workspaces.error} onRetry={() => void workspaces.refetch()} />
    );
  }

  const workspace = workspaces.data.find((entry) => entry.id === params.workspaceId);
  if (workspace === undefined) return <Navigate replace to="/" />;

  return <Navigate replace to={`/w/${workspace.id}/b/${workspace.rootBoardId}`} />;
};

const NotFound = () => {
  const { t } = useTranslation();

  return (
    <Notice hint={t('error.notFound.hint')} title={t('error.notFound.title')}>
      <Button asChild variant="primary">
        <Link to="/">{t('error.notFound.back')}</Link>
      </Button>
    </Notice>
  );
};
