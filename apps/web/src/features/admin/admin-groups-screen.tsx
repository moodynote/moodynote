import type { UserGroup, UserGroupId, UserGroupMember } from '@moodynote/shared-types';
import { Button, ConfirmDialog, MenuItem, TextField } from '@moodynote/ui';
import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../../lib/error-message';
import { useRequiredFields } from '../../lib/use-required-fields';
import { InlineLoading } from '../../shell/app-loading';
import { Avatar } from '../../shell/avatar';
import { useCopy } from '../../shell/copy';
import {
  List,
  ListRow,
  RowAction,
  RowCell,
  RowActionOnHover,
  RowLine,
  RowMenu,
  RowName,
} from '../../shell/list';
import { EmptySlip, InlinePanel, Page, PageHeader, PageSection } from '../../shell/page';
import { QueryError } from '../../shell/query-error';
import {
  useAddGroupMember,
  useCreateGroup,
  useDeleteGroup,
  useGroupMembers,
  useGroups,
  useRemoveGroupMember,
} from './use-groups';

const GROUP_COLUMNS = 'grid-cols-[minmax(0,1fr)_2rem] sm:grid-cols-[minmax(0,1fr)_6.5rem_2.5rem]';

const MEMBER_COLUMNS = 'grid-cols-[minmax(0,1fr)_2rem] sm:grid-cols-[minmax(0,1fr)_2.5rem]';

export const AdminGroupsScreen = () => {
  const { t } = useTranslation();
  const groups = useGroups();
  const deleteGroup = useDeleteGroup();
  const [openGroupId, setOpenGroupId] = useState<UserGroupId | null>(null);
  const [groupToDelete, setGroupToDelete] = useState<UserGroup | null>(null);

  return (
    <Page>
      <PageHeader
        about={t('admin.groupsAbout')}
        count={groups.data?.length}
        title={t('admin.groups')}
      />
      <PageSection>
        <CreateGroupForm />

        {groups.isPending && <InlineLoading />}
        {groups.isError && (
          <QueryError error={groups.error} onRetry={() => void groups.refetch()} />
        )}

        {groups.isSuccess && groups.data.length > 0 && (
          <List
            columnClasses={GROUP_COLUMNS}
            head={[t('admin.group'), t('admin.groupMembersAction'), '']}
            label={t('admin.groups')}
          >
            {groups.data.map((group) => (
              <GroupRow
                group={group}
                key={group.id}
                onClose={() => setOpenGroupId(null)}
                onDelete={() => setGroupToDelete(group)}
                onOpen={() => setOpenGroupId(group.id)}
                open={openGroupId === group.id}
              />
            ))}
          </List>
        )}

        {groups.isSuccess && groups.data.length === 0 && (
          <EmptySlip>{t('admin.noGroups')}</EmptySlip>
        )}
      </PageSection>

      {groupToDelete !== null && (
        <ConfirmDialog
          cancelLabel={t('common.cancel')}
          confirmLabel={t('common.delete')}
          description={
            <>
              {t('admin.deleteGroupWarning', { name: groupToDelete.name })}
              {deleteGroup.error !== null && (
                <span className="mt-3 block text-danger">{errorMessage(deleteGroup.error, t)}</span>
              )}
            </>
          }
          onConfirm={() =>
            deleteGroup.mutate(groupToDelete.id, { onSuccess: () => setGroupToDelete(null) })
          }
          onOpenChange={(open) => {
            if (!open) {
              deleteGroup.reset();
              setGroupToDelete(null);
            }
          }}
          open
          pending={deleteGroup.isPending}
          title={t('admin.deleteGroupTitle', { name: groupToDelete.name })}
        />
      )}
    </Page>
  );
};

const CreateGroupForm = () => {
  const { t } = useTranslation();
  const create = useCreateGroup();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const requiredFields = useRequiredFields();
  const missingNameError = requiredFields.requiredError(name.trim() === '');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (requiredFields.blocksSubmit(name.trim() === '')) return;

    create.mutate(
      { name: name.trim(), description: description.trim() === '' ? null : description.trim() },
      {
        onSuccess: () => {
          setName('');
          setDescription('');
        },
      },
    );
  };

  return (
    <form
      className="mt-5 flex flex-wrap items-end gap-2"
      onSubmit={submit}
      ref={requiredFields.formRef}
    >
      <div className="min-w-40 flex-1">
        <TextField
          hideLabel
          invalid={missingNameError !== undefined}
          label={t('admin.groupName')}
          maxLength={120}
          onChange={(event) => setName(event.target.value)}
          placeholder={t('admin.groupName')}
          value={name}
        />
      </div>
      <div className="min-w-48 flex-[2]">
        <TextField
          hideLabel
          label={t('admin.groupDescription')}
          maxLength={500}
          onChange={(event) => setDescription(event.target.value)}
          placeholder={t('admin.groupDescription')}
          value={description}
        />
      </div>

      <Button disabled={create.isPending} type="submit" variant="primary">
        {t('admin.createGroup')}
      </Button>

      {(missingNameError !== undefined || create.error != null) && (
        <p className="w-full px-1 text-sm text-danger" role="alert">
          {missingNameError ?? errorMessage(create.error, t)}
        </p>
      )}
    </form>
  );
};

const GroupRow = ({
  group,
  open,
  onOpen,
  onClose,
  onDelete,
}: {
  group: UserGroup;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  onDelete: () => void;
}) => {
  const { t } = useTranslation();
  const memberCountLabel = t('admin.groupMemberCount', { count: group.memberCount });
  const toggleButton = useRef<HTMLButtonElement>(null);

  return (
    <ListRow
      expandedContent={
        open && (
          <div className="px-2 pb-4">
            <GroupMembers
              group={group}
              onClose={() => {
                onClose();
                toggleButton.current?.focus();
              }}
            />
          </div>
        )
      }
    >
      <RowName name={group.name}>
        {group.description !== null && (
          <RowLine className="hidden sm:block">{group.description}</RowLine>
        )}
        <RowLine className="sm:hidden">
          {group.description === null
            ? memberCountLabel
            : `${memberCountLabel} · ${group.description}`}
        </RowLine>
      </RowName>

      <RowActionOnHover
        action={
          <RowAction
            aria-expanded={open}
            data-state={open ? 'open' : 'closed'}
            onClick={open ? onClose : onOpen}
            ref={toggleButton}
          >
            {open ? t('common.close') : t('admin.groupMembersAction')}
          </RowAction>
        }
        className="hidden sm:block"
      >
        <RowCell className="tabular-nums" column={t('admin.groupMembersAction')}>
          {group.memberCount}
        </RowCell>
      </RowActionOnHover>

      <RowMenu label={t('list.actions', { name: group.name })}>
        <MenuItem
          // The closing menu takes the focus back, so what wants it opens a moment later.
          onSelect={() => window.setTimeout(onOpen)}
        >
          {t('admin.groupMembersAction')}
        </MenuItem>
        <MenuItem danger onSelect={() => window.setTimeout(onDelete)}>
          {t('common.delete')}
        </MenuItem>
      </RowMenu>
    </ListRow>
  );
};

const GroupMembers = ({ group, onClose }: { group: UserGroup; onClose: () => void }) => {
  const { t } = useTranslation();
  const members = useGroupMembers(group.id);
  const add = useAddGroupMember();
  const remove = useRemoveGroupMember();
  const [email, setEmail] = useState('');
  const requiredFields = useRequiredFields();
  const missingEmailError = requiredFields.requiredError(email.trim() === '');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (requiredFields.blocksSubmit(email.trim() === '')) return;
    add.mutate({ groupId: group.id, email: email.trim() }, { onSuccess: () => setEmail('') });
  };

  const failure = add.error ?? remove.error;

  return (
    <InlinePanel className="mt-1">
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={submit}
        ref={requiredFields.formRef}
      >
        <div className="min-w-36 flex-1">
          <TextField
            autoFocus={window.matchMedia('(hover: hover)').matches}
            hideLabel
            invalid={missingEmailError !== undefined}
            label={t('admin.groupAddMember')}
            onChange={(event) => setEmail(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') onClose();
            }}
            placeholder={t('auth.email')}
            type="email"
            value={email}
          />
        </div>
        <Button disabled={add.isPending} type="submit" variant="secondary">
          {t('workspace.add')}
        </Button>
        <Button
          className="sm:[@media(hover:hover)]:hidden"
          onClick={onClose}
          type="button"
          variant="ghost"
        >
          {t('common.close')}
        </Button>

        {(missingEmailError !== undefined || failure != null) && (
          <p className="w-full px-1 text-sm text-danger" role="alert">
            {missingEmailError ?? errorMessage(failure, t)}
          </p>
        )}
      </form>

      {members.isPending && <InlineLoading />}
      {members.isError && (
        <QueryError error={members.error} onRetry={() => void members.refetch()} />
      )}

      {members.isSuccess && members.data.length > 0 && (
        <List
          columnClasses={MEMBER_COLUMNS}
          label={t('admin.groupMembersOf', { group: group.name })}
        >
          {members.data.map((member) => (
            <MemberRow
              groupName={group.name}
              key={member.userId}
              member={member}
              onRemove={() => remove.mutate({ groupId: group.id, userId: member.userId })}
            />
          ))}
        </List>
      )}

      {members.isSuccess && members.data.length === 0 && (
        <p className="mt-4 text-sm text-foreground-muted">{t('admin.groupEmpty')}</p>
      )}
    </InlinePanel>
  );
};

const MemberRow = ({
  member,
  groupName,
  onRemove,
}: {
  member: UserGroupMember;
  groupName: string;
  onRemove: () => void;
}) => {
  const { t } = useTranslation();
  const copy = useCopy();

  return (
    <ListRow>
      <RowName
        leading={
          <Avatar className="size-9 text-sm" name={member.displayName} url={member.avatarUrl} />
        }
        name={member.displayName}
      >
        <RowLine>{member.email}</RowLine>
      </RowName>

      <RowMenu label={t('list.actions', { name: member.displayName })}>
        <MenuItem onSelect={() => copy(member.email)}>{t('workspace.copyEmail')}</MenuItem>
        <MenuItem danger onSelect={onRemove}>
          {t('admin.removeFromGroup', { group: groupName })}
        </MenuItem>
      </RowMenu>
    </ListRow>
  );
};
