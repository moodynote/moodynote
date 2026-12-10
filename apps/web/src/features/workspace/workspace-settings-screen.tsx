import {
  WORKSPACE_ROLES,
  type MemberCandidate,
  type UserGroupId,
  type WorkspaceAccessEntry,
  type WorkspaceGroupAccess,
  type WorkspaceId,
  type WorkspaceRole,
  type WorkspaceWithAccess,
} from '@moodynote/shared-types';
import { Button, ConfirmDialog, MenuItem, Select, TextField, cn } from '@moodynote/ui';
import {
  lazy,
  Suspense,
  useEffect,
  useId,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router';
import { errorMessage, fieldErrors } from '../../lib/error-message';
import { useRequiredFields } from '../../lib/use-required-fields';
import { InlineLoading } from '../../shell/app-loading';
import { Avatar } from '../../shell/avatar';
import { useCopy } from '../../shell/copy';
import { List, ListRow, RowChoice, RowLine, RowMenu, RowName } from '../../shell/list';
import { EmptySlip, Page, PageHeader, PageSection, useSavedNotice } from '../../shell/page';
import { QueryError } from '../../shell/query-error';
import {
  prepareFocusReturn,
  RowFailure,
  RowSave,
  Setting,
  SettingGroup,
} from '../../shell/setting';
import { useGroups } from '../admin/use-groups';
import { useSession } from '../auth/session-store';
import { useBoardIcon } from '../board/board-icon';
import { useBoards, useDeletionImpact, useSetBoardIcon } from '../board/use-boards';
import { WorkspaceExport } from '../export/workspace-export';
import {
  useAddMember,
  useChangeMemberRole,
  useGrantGroupAccess,
  useMemberCandidates,
  useRemoveMember,
  useRevokeGroupAccess,
  useWorkspaceAccess,
  useWorkspaceGroupAccess,
} from './use-workspace-access';
import {
  forgetWorkspace,
  useDeleteWorkspace,
  useRenameWorkspace,
  useWorkspaces,
} from './use-workspaces';
import { WorkspaceFace } from './workspace-face';

const IconPicker = lazy(async () => ({
  default: (await import('../board/canvas/icon-picker')).IconPicker,
}));

const RoleSelect = ({
  value,
  disabled,
  size = 'sm',
  onChange,
}: {
  value: WorkspaceRole;
  disabled?: boolean;
  size?: 'sm' | 'md';
  onChange: (role: WorkspaceRole) => void;
}) => {
  const { t } = useTranslation();

  return (
    <Select
      disabled={disabled}
      hideLabel
      label={t('workspace.role')}
      onChange={(event) => onChange(event.target.value as WorkspaceRole)}
      size={size}
      value={value}
    >
      {WORKSPACE_ROLES.map((role) => (
        <option key={role} value={role}>
          {t(`role.${role}`)}
        </option>
      ))}
    </Select>
  );
};

const useRoleOptions = () => {
  const { t } = useTranslation();
  return WORKSPACE_ROLES.map((role) => ({ value: role, label: t(`role.${role}`) }));
};

const ACCESS_COLUMNS =
  'grid-cols-[minmax(0,1fr)_auto_2rem] sm:grid-cols-[minmax(0,1fr)_10rem_2.5rem]';

const useSettingsWorkspace = () => {
  const params = useParams<{ workspaceId: string }>();
  const workspaceId = params.workspaceId as WorkspaceId | undefined;
  const workspaces = useWorkspaces();
  const workspace = workspaces.data?.find((entry) => entry.id === workspaceId) ?? null;

  return { workspaceId, workspace, isOwner: workspace?.role === 'owner' };
};

export const WorkspaceGeneralScreen = () => {
  const { t } = useTranslation();
  const { workspaceId, workspace, isOwner } = useSettingsWorkspace();

  return (
    <Page>
      <PageHeader title={t('settingsNav.general')} />

      {workspace !== null && (
        <SettingGroup key={workspace.id}>
          {isOwner ? (
            <>
              <IconSetting workspace={workspace} />
              <NameSetting workspace={workspace} />
            </>
          ) : (
            <ReadOnlySettings workspace={workspace} />
          )}
        </SettingGroup>
      )}

      {workspaceId !== undefined && workspace !== null && (
        <SettingGroup>
          <Setting about={t('export.workspaceAbout')} name={t('export.title')}>
            {() => <WorkspaceExport name={workspace.name} workspaceId={workspaceId} />}
          </Setting>
        </SettingGroup>
      )}

      {isOwner && workspaceId !== undefined && workspace !== null && (
        <SettingGroup>
          <DeleteSetting name={workspace.name} workspaceId={workspaceId} />
        </SettingGroup>
      )}
    </Page>
  );
};

export const WorkspacePeopleScreen = () => {
  const { t } = useTranslation();
  const { workspaceId, workspace, isOwner } = useSettingsWorkspace();

  const access = useWorkspaceAccess(workspaceId);
  const changeRole = useChangeMemberRole(workspaceId);
  const removeMember = useRemoveMember(workspaceId);
  const selfId = useSession((state) => state.user?.id);

  const failure = changeRole.error ?? removeMember.error;

  return (
    <Page>
      <PageHeader
        about={t('workspace.peopleAbout')}
        count={access.data?.length}
        title={t('workspace.people')}
      />

      {failure != null && (
        <p className="mt-5 px-1 text-sm text-danger" role="alert">
          {errorMessage(failure, t)}
        </p>
      )}

      <PageSection>
        {isOwner && <AddMemberForm workspaceId={workspaceId} />}

        {access.isPending && <InlineLoading />}
        {access.isError && (
          <QueryError error={access.error} onRetry={() => void access.refetch()} />
        )}

        {access.isSuccess && access.data.length > 0 && (
          <List
            columnClasses={ACCESS_COLUMNS}
            head={[t('workspace.person'), t('workspace.role'), '']}
            label={t('workspace.people')}
          >
            {access.data.map((entry) => (
              <MemberRow
                entry={entry}
                isOwner={isOwner}
                isSelf={entry.userId === selfId}
                key={entry.userId}
                onChangeRole={(role) => changeRole.mutate({ userId: entry.userId, role })}
                onRemove={() => removeMember.mutate(entry.userId)}
                workspaceName={workspace?.name ?? ''}
              />
            ))}
          </List>
        )}

        {access.isSuccess && access.data.length === 0 && (
          <EmptySlip>{t('workspace.noPeople')}</EmptySlip>
        )}
      </PageSection>
    </Page>
  );
};

export const WorkspaceGroupsScreen = () => {
  const { t } = useTranslation();
  const { workspaceId, isOwner } = useSettingsWorkspace();

  const groups = useWorkspaceGroupAccess(workspaceId);
  const grantGroup = useGrantGroupAccess(workspaceId);
  const revokeGroup = useRevokeGroupAccess(workspaceId);

  const globalRole = useSession((state) => state.user?.globalRole);
  const canListGroups = globalRole === 'super_admin' || globalRole === 'owner';

  const failure = grantGroup.error ?? revokeGroup.error;

  return (
    <Page>
      <PageHeader
        about={t('workspace.groupsAbout')}
        count={groups.data?.length}
        title={t('workspace.groups')}
      />

      {failure != null && (
        <p className="mt-5 px-1 text-sm text-danger" role="alert">
          {errorMessage(failure, t)}
        </p>
      )}

      <PageSection>
        {isOwner &&
          (canListGroups ? (
            <GrantGroupForm
              grantedGroupIds={(groups.data ?? []).map((entry) => entry.groupId)}
              workspaceId={workspaceId}
            />
          ) : (
            <p className="mt-5 text-sm text-foreground-muted">{t('workspace.groupsNeedAdmin')}</p>
          ))}

        {groups.isPending && <InlineLoading />}
        {groups.isError && (
          <QueryError error={groups.error} onRetry={() => void groups.refetch()} />
        )}

        {groups.isSuccess && groups.data.length > 0 && (
          <List
            columnClasses={ACCESS_COLUMNS}
            head={[t('workspace.group'), t('workspace.role'), '']}
            label={t('workspace.groups')}
          >
            {groups.data.map((entry) => (
              <GroupRow
                entry={entry}
                isOwner={isOwner}
                key={entry.groupId}
                onChangeRole={(role) => grantGroup.mutate({ groupId: entry.groupId, role })}
                onRevoke={() => revokeGroup.mutate(entry.groupId)}
              />
            ))}
          </List>
        )}

        {groups.isSuccess && groups.data.length === 0 && (
          <EmptySlip>{t('workspace.noGroups')}</EmptySlip>
        )}
      </PageSection>
    </Page>
  );
};

const DeleteSetting = ({ workspaceId, name }: { workspaceId: WorkspaceId; name: string }) => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [isConfirming, setIsConfirming] = useState(false);

  const boards = useBoards(workspaceId);
  const rootBoardId = boards.data?.find((board) => board.parentBoardId === null)?.id ?? null;
  const impact = useDeletionImpact(isConfirming ? rootBoardId : null);
  const remove = useDeleteWorkspace();

  return (
    <Setting about={t('workspace.deleteRecovery')} name={t('workspace.deleteTitle')}>
      {() => (
        <div>
          <Button
            className="max-sm:h-10 max-sm:px-4"
            onClick={() => setIsConfirming(true)}
            size="sm"
            variant="danger"
          >
            {t('workspace.deleteButton')}
          </Button>

          {isConfirming && (
            <ConfirmDialog
              cancelLabel={t('common.cancel')}
              confirmLabel={t('workspace.deleteConfirm')}
              description={
                <>
                  {impact.data === undefined
                    ? t('board.deleteCounting')
                    : t(
                        impact.data.elementCount === 0
                          ? 'workspace.deleteImpactEmpty'
                          : 'workspace.deleteImpact',
                        {
                          count: impact.data.boardCount,
                          elements: t('board.elementCount', { count: impact.data.elementCount }),
                        },
                      )}{' '}
                  {t('workspace.deleteRecovery')}
                  {remove.error !== null && (
                    <span className="mt-3 block text-danger">{errorMessage(remove.error, t)}</span>
                  )}
                </>
              }
              onConfirm={() => {
                // React Query drops mutate callbacks on unmount, which the invalidation causes.
                void remove
                  .mutateAsync(workspaceId)
                  .then(() => {
                    forgetWorkspace(workspaceId);
                    void navigate('/');
                  })
                  .catch(() => undefined);
              }}
              onOpenChange={(open) => {
                if (!open) setIsConfirming(false);
              }}
              open
              pending={remove.isPending || impact.isPending}
              title={t('workspace.deleteDialogTitle', { name })}
            />
          )}
        </div>
      )}
    </Setting>
  );
};

const ReadOnlySettings = ({ workspace }: { workspace: WorkspaceWithAccess }) => {
  const { t } = useTranslation();
  const face = useBoardIcon(workspace.icon, workspace.name);

  return (
    <>
      <Setting name={t('workspace.icon')}>
        {() => (
          <WorkspaceFace
            className="size-11 rounded-control"
            icon={face}
            tint={workspace.iconColor}
          />
        )}
      </Setting>
      <Setting name={t('workspace.nameRow')}>
        {() => <p className="truncate text-body">{workspace.name}</p>}
      </Setting>
      <Setting name={t('workspace.yourRole')}>
        {() => <p className="text-body">{t(`role.${workspace.role}`)}</p>}
      </Setting>
    </>
  );
};

const IconSetting = ({ workspace }: { workspace: WorkspaceWithAccess }) => {
  const { t } = useTranslation();
  const markSaved = useSavedNotice();
  const saveIcon = useSetBoardIcon(workspace.id);
  const [isPicking, setIsPicking] = useState(false);
  const face = useBoardIcon(workspace.icon, workspace.name);

  return (
    <Setting name={t('workspace.icon')}>
      {() => (
        <div className="relative self-start">
          <button
            aria-expanded={isPicking}
            aria-label={t('workspace.iconLabel')}
            className={cn(
              'block rounded-control transition-opacity hover:opacity-80',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
            )}
            onClick={() => setIsPicking((value) => !value)}
            title={t('workspace.iconLabel')}
            type="button"
          >
            <WorkspaceFace
              className="size-11 rounded-control"
              icon={face}
              tint={workspace.iconColor}
            />
          </button>

          {isPicking && (
            <div className="absolute left-0 top-full z-[var(--z-popover)] mt-2">
              <Suspense fallback={null}>
                <IconPicker
                  color={workspace.iconColor}
                  currentIcon={workspace.icon}
                  onClose={() => setIsPicking(false)}
                  onColor={(iconColor) => {
                    saveIcon.mutate(
                      { boardId: workspace.rootBoardId, iconColor },
                      { onSuccess: markSaved },
                    );
                  }}
                  onPick={(icon) => {
                    saveIcon.mutate(
                      { boardId: workspace.rootBoardId, icon },
                      { onSuccess: markSaved },
                    );
                    setIsPicking(false);
                  }}
                />
              </Suspense>
            </div>
          )}

          {saveIcon.error !== null && (
            <p className="mt-2 text-sm text-danger" role="alert">
              {errorMessage(saveIcon.error, t)}
            </p>
          )}
        </div>
      )}
    </Setting>
  );
};

const NameSetting = ({ workspace }: { workspace: WorkspaceWithAccess }) => {
  const { t } = useTranslation();
  const markSaved = useSavedNotice();
  const rename = useRenameWorkspace(workspace.id);
  const requiredFields = useRequiredFields();
  const [name, setName] = useState(workspace.name);

  const trimmedName = name.trim();
  const missingNameError = requiredFields.requiredError(trimmedName === '');
  const errorsByField = fieldErrors(rename.error, t);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (requiredFields.blocksSubmit(trimmedName === '') || trimmedName === workspace.name) return;
    const returnFocus = prepareFocusReturn(requiredFields.formRef.current);
    rename.mutate(trimmedName, {
      onSuccess: (saved) => {
        returnFocus();
        setName(saved.name);
        markSaved();
      },
    });
  };

  const revertOnEscape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || name === workspace.name) return;
    event.preventDefault();
    setName(workspace.name);
    rename.reset();
  };

  return (
    <Setting labelsField name={t('workspace.nameRow')}>
      {(id) => (
        <>
          <form
            className="flex items-start gap-2"
            noValidate
            onKeyDown={revertOnEscape}
            onSubmit={submit}
            ref={requiredFields.formRef}
          >
            <div className="min-w-0 flex-1 sm:max-w-[22.5rem]">
              <TextField
                error={missingNameError ?? errorsByField.name}
                id={id}
                onChange={(event) => setName(event.target.value)}
                required
                value={name}
              />
            </div>
            <RowSave changed={trimmedName !== workspace.name} pending={rename.isPending} />
          </form>
          <RowFailure error={rename.error} fields={errorsByField} />
        </>
      )}
    </Setting>
  );
};

const GrantGroupForm = ({
  workspaceId,
  grantedGroupIds,
}: {
  workspaceId: WorkspaceId | undefined;
  grantedGroupIds: UserGroupId[];
}) => {
  const { t } = useTranslation();
  const groups = useGroups();
  const grant = useGrantGroupAccess(workspaceId);
  const [role, setRole] = useState<WorkspaceRole>('editor');
  const [groupId, setGroupId] = useState<UserGroupId | ''>('');
  const requiredFields = useRequiredFields();
  const missingGroupError = requiredFields.requiredError(groupId === '');

  const availableGroups = (groups.data ?? []).filter(
    (group) => !grantedGroupIds.includes(group.id),
  );

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (requiredFields.blocksSubmit(groupId === '') || groupId === '') return;
    grant.mutate({ groupId, role }, { onSuccess: () => setGroupId('') });
  };

  if (groups.isSuccess && availableGroups.length === 0) {
    return (
      <p className="text-sm text-foreground-muted">
        {groups.data.length === 0 ? t('workspace.noGroupsExist') : t('workspace.allGroupsGranted')}
      </p>
    );
  }

  return (
    <form
      className="mt-5 flex flex-wrap items-end gap-2"
      onSubmit={submit}
      ref={requiredFields.formRef}
    >
      <div className="min-w-48 flex-1">
        <Select
          hideLabel
          invalid={missingGroupError !== undefined}
          label={t('workspace.addGroup')}
          onChange={(event) => setGroupId(event.target.value as UserGroupId | '')}
          value={groupId}
        >
          <option value="">{t('workspace.chooseGroup')}</option>
          {availableGroups.map((group) => (
            <option key={group.id} value={group.id}>
              {group.name}
            </option>
          ))}
        </Select>
      </div>

      <div className="w-32">
        <RoleSelect onChange={setRole} size="md" value={role} />
      </div>

      <Button disabled={grant.isPending} type="submit" variant="primary">
        {t('workspace.add')}
      </Button>

      {missingGroupError !== undefined && (
        <p className="w-full px-1 text-sm text-danger" role="alert">
          {missingGroupError}
        </p>
      )}
    </form>
  );
};

const useDebounced = (value: string, delayMs = 200): string => {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
};

const AddMemberForm = ({ workspaceId }: { workspaceId: WorkspaceId | undefined }) => {
  const { t } = useTranslation();
  const add = useAddMember(workspaceId);
  const listId = useId();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<WorkspaceRole>('editor');
  const [isListDismissed, setIsListDismissed] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const query = useDebounced(isListDismissed ? '' : email.trim());
  const candidates = useMemberCandidates(workspaceId, query);
  const suggestions = candidates.data ?? [];
  // The debounced query is checked too, or a cached list flashes open on an emptied field.
  const isListOpen =
    isFocused && !isListDismissed && email.trim() !== '' && query !== '' && candidates.isSuccess;
  const activeIndex = Math.min(highlightedIndex, suggestions.length - 1);

  const pick = (candidate: MemberCandidate) => {
    setEmail(candidate.email);
    setIsListDismissed(true);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!isListOpen) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlightedIndex(Math.min(activeIndex + 1, suggestions.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlightedIndex(Math.max(activeIndex - 1, 0));
    } else if (event.key === 'Enter') {
      const candidate = suggestions[activeIndex];
      if (candidate !== undefined) {
        event.preventDefault();
        pick(candidate);
      }
    } else if (event.key === 'Escape') {
      setIsListDismissed(true);
    }
  };

  const requiredFields = useRequiredFields();
  const missingEmailError = requiredFields.requiredError(email.trim() === '');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (requiredFields.blocksSubmit(email.trim() === '')) return;

    add.mutate({ email: email.trim(), role }, { onSuccess: () => setEmail('') });
  };

  return (
    <form
      className="mt-5 flex flex-wrap items-end gap-2"
      onSubmit={submit}
      ref={requiredFields.formRef}
    >
      <div className="relative min-w-48 flex-1">
        <TextField
          aria-autocomplete="list"
          aria-controls={isListOpen ? listId : undefined}
          aria-expanded={isListOpen}
          autoComplete="off"
          hideLabel
          invalid={missingEmailError !== undefined}
          label={t('workspace.addMember')}
          onBlur={() => setIsFocused(false)}
          onChange={(event) => {
            setEmail(event.target.value);
            setIsListDismissed(false);
            setHighlightedIndex(0);
          }}
          onFocus={() => setIsFocused(true)}
          onKeyDown={handleKeyDown}
          placeholder={t('workspace.nameOrEmail')}
          role="combobox"
          type="email"
          value={email}
        />

        {isListOpen && (
          <ul
            className={cn(
              'absolute inset-x-0 top-full z-[var(--z-popover)] mt-1 max-h-72 overflow-y-auto',
              'rounded-group bg-surface p-1 shadow-floating',
            )}
            id={listId}
            role="listbox"
          >
            {suggestions.map((candidate, index) => (
              <li aria-selected={index === activeIndex} key={candidate.userId} role="option">
                <button
                  className={cn(
                    'flex w-full items-center gap-3 rounded-item px-2.5 py-2 text-left',
                    index === activeIndex && 'bg-surface-muted',
                  )}
                  onClick={() => pick(candidate)}
                  // Keeps the field focused: its blur would close the list before the click lands.
                  onPointerDown={(event) => event.preventDefault()}
                  onPointerMove={() => setHighlightedIndex(index)}
                  tabIndex={-1}
                  type="button"
                >
                  <Avatar
                    className="size-7 text-xs"
                    name={candidate.displayName}
                    url={candidate.avatarUrl}
                  />
                  <span className="min-w-0">
                    <span className="block truncate text-sm">{candidate.displayName}</span>
                    <span className="block truncate text-xs text-foreground-muted">
                      {candidate.email}
                    </span>
                  </span>
                </button>
              </li>
            ))}

            {suggestions.length === 0 && (
              <li className="px-2.5 py-2 text-sm text-foreground-muted">
                {t('workspace.noCandidates')}
              </li>
            )}
          </ul>
        )}
      </div>

      <div className="w-32">
        <RoleSelect onChange={setRole} size="md" value={role} />
      </div>

      <Button disabled={add.isPending} type="submit" variant="primary">
        {t('workspace.add')}
      </Button>

      {(missingEmailError !== undefined || add.error != null) && (
        <p className="w-full px-1 text-sm text-danger" role="alert">
          {missingEmailError ?? errorMessage(add.error, t)}
        </p>
      )}
    </form>
  );
};

const MemberRow = ({
  entry,
  isOwner,
  isSelf,
  workspaceName,
  onChangeRole,
  onRemove,
}: {
  entry: WorkspaceAccessEntry;
  isOwner: boolean;
  isSelf: boolean;
  workspaceName: string;
  onChangeRole: (role: WorkspaceRole) => void;
  onRemove: () => void;
}) => {
  const { t } = useTranslation();
  const roleOptions = useRoleOptions();
  const copy = useCopy();
  const groupNames = entry.viaGroups.map((group) => group.groupName).join(', ');

  return (
    <ListRow>
      <RowName
        aside={isSelf ? t('admin.you') : undefined}
        leading={
          <Avatar className="size-9 text-sm" name={entry.displayName} url={entry.avatarUrl} />
        }
        name={entry.displayName}
      >
        <RowLine>{entry.email}</RowLine>
        {entry.viaGroups.length > 0 && (
          <RowLine className="whitespace-normal">
            {entry.directRole === null
              ? t('workspace.viaGroupOnly', { groups: groupNames })
              : t('workspace.alsoViaGroup', { groups: groupNames })}
          </RowLine>
        )}
      </RowName>

      <RowChoice
        label={t('workspace.role')}
        onChange={isOwner && entry.directRole !== null ? onChangeRole : undefined}
        options={roleOptions}
        value={entry.directRole ?? entry.role}
      />

      <RowMenu label={t('list.actions', { name: entry.displayName })}>
        <MenuItem onSelect={() => copy(entry.email)}>{t('workspace.copyEmail')}</MenuItem>
        {isOwner && entry.directRole !== null && (
          <MenuItem danger onSelect={onRemove}>
            {t('workspace.removeFrom', { workspace: workspaceName })}
          </MenuItem>
        )}
      </RowMenu>
    </ListRow>
  );
};

const GroupRow = ({
  entry,
  isOwner,
  onChangeRole,
  onRevoke,
}: {
  entry: WorkspaceGroupAccess;
  isOwner: boolean;
  onChangeRole: (role: WorkspaceRole) => void;
  onRevoke: () => void;
}) => {
  const { t } = useTranslation();
  const roleOptions = useRoleOptions();

  return (
    <ListRow>
      <RowName name={entry.groupName}>
        <RowLine>{t('workspace.groupMembers', { count: entry.memberCount })}</RowLine>
      </RowName>

      <RowChoice
        label={t('workspace.role')}
        onChange={isOwner ? onChangeRole : undefined}
        options={roleOptions}
        value={entry.role}
      />

      {isOwner && (
        <RowMenu label={t('list.actions', { name: entry.groupName })}>
          <MenuItem danger onSelect={onRevoke}>
            {t('workspace.revoke')}
          </MenuItem>
        </RowMenu>
      )}
    </ListRow>
  );
};
