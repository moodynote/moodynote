import {
  INVITE_LIFETIME_DAYS,
  PASSWORD_MIN_LENGTH,
  type AdminInvite,
  type AdminUser,
  type GlobalRole,
  type InviteSent,
  type UserId,
} from '@moodynote/shared-types';
import { Button, ConfirmDialog, MenuItem, Select, TextField, cn } from '@moodynote/ui';
import type { TFunction } from 'i18next';
import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage, fieldErrors } from '../../lib/error-message';
import { InlineLoading } from '../../shell/app-loading';
import { Avatar } from '../../shell/avatar';
import {
  List,
  ListFind,
  ListRow,
  RowCell,
  RowChoice,
  RowLine,
  RowMenu,
  RowName,
} from '../../shell/list';
import { EmptySlip, InlinePanel, Page, PageHeader, PageSection } from '../../shell/page';
import { QueryError } from '../../shell/query-error';
import { useSession } from '../auth/session-store';
import {
  useAdminUsers,
  useCreateUser,
  useDeleteUser,
  useResetUserPassword,
  useUpdateUser,
} from './use-admin';
import {
  useInvites,
  useResendInvite,
  useRevokeInvite,
  useSendInvite,
  useSetInviteRole,
} from './use-invites';

const GLOBAL_ROLES: GlobalRole[] = ['member', 'owner', 'super_admin'];

const DAY_MS = 24 * 60 * 60_000;

const useGlobalRoleOptions = () => {
  const { t } = useTranslation();
  return GLOBAL_ROLES.map((role) => ({ value: role, label: t(`globalRole.${role}`) }));
};

const USER_COLUMNS =
  'grid-cols-[minmax(0,1fr)_auto_2rem] sm:grid-cols-[minmax(0,1fr)_9rem_8rem_2.5rem]';

export const AdminUsersScreen = () => {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const [activePanel, setActivePanel] = useState<'invite' | 'create' | null>(null);
  const [userToDelete, setUserToDelete] = useState<AdminUser | null>(null);

  const users = useAdminUsers(search);
  const invites = useInvites();
  const update = useUpdateUser();
  const deleteUser = useDeleteUser();
  const setInviteRole = useSetInviteRole();
  const revokeInvite = useRevokeInvite();
  const selfId = useSession((state) => state.user?.id);

  const failure = update.error ?? setInviteRole.error ?? revokeInvite.error;

  const normalizedSearch = search.trim().toLowerCase();
  const matchingInvites = (invites.data ?? []).filter((invite) =>
    invite.email.includes(normalizedSearch),
  );
  const togglePanel = (panel: 'invite' | 'create') =>
    setActivePanel((current) => (current === panel ? null : panel));

  return (
    <Page>
      <PageHeader
        action={
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <ListFind onChange={setSearch} value={search} />
            <Button onClick={() => togglePanel('invite')} size="sm" variant="secondary">
              {activePanel === 'invite' ? t('common.cancel') : t('admin.invite')}
            </Button>
            <Button onClick={() => togglePanel('create')} size="sm" variant="secondary">
              {activePanel === 'create' ? t('common.cancel') : t('admin.addUser')}
            </Button>
          </div>
        }
        count={users.data?.total}
        title={t('admin.users')}
      />
      <PageSection>
        {activePanel === 'invite' && <InviteForm onDone={() => setActivePanel(null)} />}
        {activePanel === 'create' && <CreateUserForm onDone={() => setActivePanel(null)} />}

        {failure !== null && (
          <p className="mt-4 text-sm text-danger" role="alert">
            {errorMessage(failure, t)}
          </p>
        )}

        {users.isPending && <InlineLoading />}
        {users.isError && <QueryError error={users.error} onRetry={() => void users.refetch()} />}
        {invites.isError && (
          <QueryError error={invites.error} onRetry={() => void invites.refetch()} />
        )}

        {users.isSuccess && users.data.users.length + matchingInvites.length > 0 && (
          <List
            columnClasses={USER_COLUMNS}
            head={[t('admin.person'), t('admin.status'), t('admin.role'), '']}
            label={t('admin.users')}
          >
            {matchingInvites.map((invite) => (
              <InviteRow
                invite={invite}
                key={invite.id}
                onRevoke={() => revokeInvite.mutate(invite.id)}
                onRoleChange={(globalRole) =>
                  setInviteRole.mutate({ inviteId: invite.id, globalRole })
                }
              />
            ))}
            {users.data.users.map((user) => (
              <UserRow
                isSelf={user.id === selfId}
                key={user.id}
                onDelete={() => setUserToDelete(user)}
                onUpdate={(patch) => update.mutate({ userId: user.id, patch })}
                user={user}
              />
            ))}
          </List>
        )}

        {users.isSuccess && users.data.users.length === 0 && matchingInvites.length === 0 && (
          <EmptySlip>{t('admin.noUsers')}</EmptySlip>
        )}
      </PageSection>

      {userToDelete !== null && (
        <ConfirmDialog
          cancelLabel={t('common.cancel')}
          confirmLabel={t('common.delete')}
          description={
            <>
              {userToDelete.deletionDueAt === null
                ? t('admin.deleteUserWarning', { name: userToDelete.displayName })
                : t('admin.deleteNowWarning', { name: userToDelete.displayName })}
              {deleteUser.error !== null && (
                <span className="mt-3 block text-danger">{errorMessage(deleteUser.error, t)}</span>
              )}
            </>
          }
          onConfirm={() =>
            deleteUser.mutate(
              { userId: userToDelete.id, anonymiseNow: userToDelete.deletionDueAt !== null },
              { onSuccess: () => setUserToDelete(null) },
            )
          }
          onOpenChange={(open) => {
            if (!open) {
              deleteUser.reset();
              setUserToDelete(null);
            }
          }}
          open
          pending={deleteUser.isPending}
          title={
            userToDelete.deletionDueAt === null
              ? t('admin.deleteUserTitle', { name: userToDelete.displayName })
              : t('admin.deleteNowTitle', { name: userToDelete.displayName })
          }
        />
      )}
    </Page>
  );
};

const UserRow = ({
  user,
  isSelf,
  onUpdate,
  onDelete,
}: {
  user: AdminUser;
  isSelf: boolean;
  onUpdate: (patch: { globalRole?: GlobalRole; isActive?: boolean }) => void;
  onDelete: () => void;
}) => {
  const { t, i18n } = useTranslation();
  const roleOptions = useGlobalRoleOptions();
  const [isResettingPassword, setIsResettingPassword] = useState(false);
  const deletionDate =
    user.deletionDueAt === null
      ? null
      : new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' }).format(
          new Date(user.deletionDueAt),
        );
  const status =
    deletionDate !== null
      ? t('admin.leaving', { date: deletionDate })
      : user.isActive
        ? t('admin.active')
        : t('admin.deactivated');
  const statusClassName =
    deletionDate !== null ? 'text-danger' : !user.isActive && 'text-foreground-muted';

  return (
    <ListRow>
      <RowName
        aside={isSelf ? t('admin.you') : undefined}
        leading={
          <Avatar
            className={cn('size-9 text-sm', !user.isActive && 'opacity-50')}
            name={user.displayName}
            url={user.avatarUrl}
          />
        }
        muted={!user.isActive}
        name={user.displayName}
      >
        <RowLine>{user.email}</RowLine>
        {(deletionDate !== null || !user.isActive) && (
          <RowLine className={cn('sm:hidden', deletionDate !== null && 'text-danger')}>
            {status}
          </RowLine>
        )}
      </RowName>

      <RowCell className={cn('hidden sm:block', statusClassName)} column={t('admin.status')}>
        {status}
      </RowCell>

      <RowChoice
        label={t('admin.role')}
        onChange={(globalRole) => onUpdate({ globalRole })}
        options={roleOptions}
        value={user.globalRole}
      />

      <RowMenu label={t('list.actions', { name: user.displayName })}>
        <MenuItem onSelect={() => onUpdate({ isActive: !user.isActive })}>
          {deletionDate !== null
            ? t('admin.restore')
            : user.isActive
              ? t('admin.deactivate')
              : t('admin.activate')}
        </MenuItem>
        <MenuItem
          // The closing menu takes the focus back, so the form opens a moment later.
          onSelect={() => window.setTimeout(() => setIsResettingPassword(true))}
        >
          {t('admin.resetPassword')}
        </MenuItem>
        <MenuItem danger onSelect={onDelete}>
          {deletionDate !== null ? t('admin.deleteNow') : t('common.delete')}
        </MenuItem>
      </RowMenu>

      {isResettingPassword && (
        <div className="col-span-full pb-2">
          <ResetPasswordForm onDone={() => setIsResettingPassword(false)} userId={user.id} />
        </div>
      )}
    </ListRow>
  );
};

const ResetPasswordForm = ({ userId, onDone }: { userId: UserId; onDone: () => void }) => {
  const { t } = useTranslation();
  const resetPassword = useResetUserPassword();
  const [password, setPassword] = useState('');
  const resetFieldErrors = fieldErrors(resetPassword.error, t);

  return (
    <InlinePanel className="mt-1">
      <form
        className="flex flex-wrap items-start gap-3"
        noValidate
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          resetPassword.mutate({ userId, password }, { onSuccess: onDone });
        }}
      >
        <div className="min-w-48 flex-1">
          <TextField
            autoComplete="new-password"
            autoFocus
            error={resetFieldErrors.password}
            hideLabel
            hint={t('auth.passwordRule', { count: PASSWORD_MIN_LENGTH })}
            label={t('admin.newPasswordFor')}
            minLength={PASSWORD_MIN_LENGTH}
            onChange={(event) => setPassword(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') onDone();
            }}
            placeholder={t('admin.newPasswordFor')}
            required
            type="password"
            value={password}
          />
        </div>
        <Button disabled={resetPassword.isPending} type="submit" variant="primary">
          {t('common.save')}
        </Button>
        <Button onClick={onDone} type="button" variant="ghost">
          {t('common.cancel')}
        </Button>
      </form>
    </InlinePanel>
  );
};

const CreateUserForm = ({ onDone }: { onDone: () => void }) => {
  const { t } = useTranslation();
  const create = useCreateUser();

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [globalRole, setGlobalRole] = useState<GlobalRole>('member');

  const createFieldErrors = fieldErrors(create.error, t);

  return (
    <InlinePanel>
      <form
        className="flex flex-col gap-5"
        noValidate
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          create.mutate({ displayName, email, password, globalRole }, { onSuccess: onDone });
        }}
      >
        <p className="text-sm leading-relaxed text-foreground-muted">{t('admin.addUserHint')}</p>

        <TextField
          error={createFieldErrors.displayName}
          label={t('auth.displayName')}
          onChange={(event) => setDisplayName(event.target.value)}
          required
          value={displayName}
        />
        <TextField
          error={createFieldErrors.email}
          inputMode="email"
          label={t('auth.email')}
          onChange={(event) => setEmail(event.target.value)}
          required
          type="email"
          value={email}
        />
        <TextField
          autoComplete="new-password"
          error={createFieldErrors.password}
          hint={t('auth.passwordRule', { count: PASSWORD_MIN_LENGTH })}
          label={t('auth.password')}
          minLength={PASSWORD_MIN_LENGTH}
          onChange={(event) => setPassword(event.target.value)}
          required
          type="password"
          value={password}
        />

        <Select
          label={t('admin.role')}
          onChange={(event) => setGlobalRole(event.target.value as GlobalRole)}
          value={globalRole}
        >
          {GLOBAL_ROLES.map((role) => (
            <option key={role} value={role}>
              {t(`globalRole.${role}`)}
            </option>
          ))}
        </Select>

        {create.isError && Object.keys(createFieldErrors).length === 0 && (
          <p className="text-sm text-danger" role="alert">
            {errorMessage(create.error, t)}
          </p>
        )}

        <Button className="self-start" disabled={create.isPending} type="submit" variant="primary">
          {create.isPending ? t('common.working') : t('admin.createUser')}
        </Button>
      </form>
    </InlinePanel>
  );
};

const formatInvitedLine = (invite: AdminInvite, t: TFunction): string => {
  const inviter =
    invite.invitedBy === null
      ? t('admin.invited')
      : t('admin.invitedBy', { name: invite.invitedBy });
  const workspaceParts =
    invite.workspace === null
      ? []
      : [
          t('admin.inviteInto', {
            workspace: invite.workspace.name,
            role: t(`role.${invite.workspace.role}`),
          }),
        ];
  return [inviter, ...workspaceParts].join(' · ');
};

const formatInviteExpiry = (invite: AdminInvite, t: TFunction): string => {
  const remainingMs = Date.parse(invite.expiresAt) - Date.now();
  if (remainingMs <= 0) return t('admin.inviteExpired');
  if (remainingMs < DAY_MS) return t('admin.inviteExpiresToday');
  return t('admin.inviteExpiresIn', { count: Math.ceil(remainingMs / DAY_MS) });
};

const InviteRow = ({
  invite,
  onRoleChange,
  onRevoke,
}: {
  invite: AdminInvite;
  onRoleChange: (globalRole: GlobalRole) => void;
  onRevoke: () => void;
}) => {
  const { t } = useTranslation();
  const roleOptions = useGlobalRoleOptions();
  const resend = useResendInvite();
  const status = resend.isPending ? t('common.working') : formatInviteExpiry(invite, t);

  return (
    <ListRow>
      <RowName
        leading={<Avatar className="size-9 text-sm opacity-50" name={invite.email} url={null} />}
        muted
        name={invite.email}
      >
        <RowLine>{formatInvitedLine(invite, t)}</RowLine>
        <RowLine className="sm:hidden">{status}</RowLine>
      </RowName>

      <RowCell className="hidden text-foreground-muted sm:block" column={t('admin.status')}>
        {status}
      </RowCell>

      <RowChoice
        label={t('admin.role')}
        onChange={onRoleChange}
        options={roleOptions}
        value={invite.globalRole}
      />

      <RowMenu label={t('list.actions', { name: invite.email })}>
        <MenuItem onSelect={() => resend.mutate(invite.id)}>{t('admin.resend')}</MenuItem>
        <MenuItem danger onSelect={onRevoke}>
          {t('admin.revoke')}
        </MenuItem>
      </RowMenu>

      {resend.isError && (
        <p className="col-span-full pb-2 text-sm text-danger" role="alert">
          {errorMessage(resend.error, t)}
        </p>
      )}
      {resend.data !== undefined && (
        <div className="col-span-full pb-2">
          <InviteSentPanel onDone={() => resend.reset()} sent={resend.data} />
        </div>
      )}
    </ListRow>
  );
};

const InviteForm = ({ onDone }: { onDone: () => void }) => {
  const { t } = useTranslation();
  const send = useSendInvite();

  const [email, setEmail] = useState('');
  const [globalRole, setGlobalRole] = useState<GlobalRole>('member');

  const sendFieldErrors = fieldErrors(send.error, t);

  if (send.data !== undefined) return <InviteSentPanel onDone={onDone} sent={send.data} />;

  return (
    <InlinePanel>
      <form
        className="flex flex-col gap-5"
        noValidate
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          send.mutate({ email, globalRole });
        }}
      >
        <p className="text-sm leading-relaxed text-foreground-muted">
          {t('admin.inviteHint', { count: INVITE_LIFETIME_DAYS })}
        </p>

        <TextField
          autoFocus
          error={sendFieldErrors.email}
          inputMode="email"
          label={t('auth.email')}
          onChange={(event) => setEmail(event.target.value)}
          required
          type="email"
          value={email}
        />

        <Select
          label={t('admin.role')}
          onChange={(event) => setGlobalRole(event.target.value as GlobalRole)}
          value={globalRole}
        >
          {GLOBAL_ROLES.map((role) => (
            <option key={role} value={role}>
              {t(`globalRole.${role}`)}
            </option>
          ))}
        </Select>

        {send.isError && Object.keys(sendFieldErrors).length === 0 && (
          <p className="text-sm text-danger" role="alert">
            {errorMessage(send.error, t)}
          </p>
        )}

        <Button className="self-start" disabled={send.isPending} type="submit" variant="primary">
          {send.isPending ? t('common.working') : t('admin.sendInvite')}
        </Button>
      </form>
    </InlinePanel>
  );
};

const InviteSentPanel = ({ sent, onDone }: { sent: InviteSent; onDone: () => void }) => {
  const { t } = useTranslation();
  const linkField = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(sent.link);
      setCopied(true);
    } catch {
      // When the browser refuses the clipboard, the selected link can still be copied by hand.
      linkField.current?.select();
    }
  };

  return (
    <InlinePanel>
      <p className="text-sm leading-relaxed" role="status">
        {sent.delivery === 'sent'
          ? t('admin.inviteSent', { email: sent.invite.email })
          : sent.delivery === 'unavailable'
            ? t('admin.inviteNoEmail')
            : t('admin.inviteNotSent')}
      </p>

      <div className="mt-4 flex items-end gap-3">
        <div className="min-w-0 flex-1">
          <TextField
            label={t('admin.inviteLink')}
            onFocus={(event) => event.currentTarget.select()}
            readOnly
            ref={linkField}
            value={sent.link}
          />
        </div>
        <Button onClick={() => void copyLink()} variant="secondary">
          {copied ? t('admin.copied') : t('admin.copyLink')}
        </Button>
      </div>

      <Button className="mt-4" onClick={onDone} size="sm" variant="ghost">
        {t('common.close')}
      </Button>
    </InlinePanel>
  );
};
