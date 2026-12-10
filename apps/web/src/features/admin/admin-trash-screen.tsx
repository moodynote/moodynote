import type { TrashedWorkspace } from '@moodynote/shared-types';
import { ConfirmDialog } from '@moodynote/ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../../lib/error-message';
import { InlineLoading } from '../../shell/app-loading';
import { List, ListRow, RowLine, RowName } from '../../shell/list';
import { EmptySlip, Page, PageHeader, PageSection } from '../../shell/page';
import { QueryError } from '../../shell/query-error';
import { TrashCells, TrashLine } from '../trash/trash-row';
import { usePurgeWorkspace, useRestoreWorkspace, useWorkspaceTrash } from '../trash/use-trash';
import { RetentionSetting } from './admin-instance-screen';

const TRASH_COLUMNS =
  'grid-cols-[minmax(0,1fr)_2rem] sm:grid-cols-[minmax(0,1fr)_9rem_6.5rem_2.5rem]';

export const AdminTrashScreen = () => {
  const { t } = useTranslation();
  const workspaces = useWorkspaceTrash();
  const restore = useRestoreWorkspace();
  const purge = usePurgeWorkspace();
  const [workspaceToPurge, setWorkspaceToPurge] = useState<TrashedWorkspace | null>(null);

  return (
    <Page>
      <PageHeader
        about={t('trash.workspacesAbout')}
        count={workspaces.data?.length}
        title={t('trash.title')}
      />
      <RetentionSetting about={t('admin.trashRetentionAbout')} setting="retentionGracePeriodDays" />
      <PageSection>
        {workspaces.isPending && <InlineLoading />}
        {workspaces.isError && (
          <QueryError error={workspaces.error} onRetry={() => void workspaces.refetch()} />
        )}
        {workspaces.isSuccess && workspaces.data.length === 0 && (
          <EmptySlip>{t('trash.empty')}</EmptySlip>
        )}
        {workspaces.isSuccess && workspaces.data.length > 0 && (
          <List
            columnClasses={TRASH_COLUMNS}
            head={[t('trash.workspace'), t('trash.deleted'), t('trash.goes'), '']}
            label={t('trash.title')}
          >
            {workspaces.data.map((workspace) => (
              <ListRow key={workspace.id}>
                <RowName name={workspace.name}>
                  <RowLine>{t('trash.boards', { count: workspace.boardCount })}</RowLine>
                  <TrashLine thing={workspace} />
                </RowName>
                <TrashCells
                  busy={restore.isPending}
                  name={workspace.name}
                  onPurge={() => setWorkspaceToPurge(workspace)}
                  onRestore={() => restore.mutate(workspace.id)}
                  thing={workspace}
                />
              </ListRow>
            ))}
          </List>
        )}
        {restore.error !== null && (
          <p className="mt-3 text-sm text-danger" role="alert">
            {errorMessage(restore.error, t)}
          </p>
        )}
      </PageSection>

      {workspaceToPurge !== null && (
        <ConfirmDialog
          cancelLabel={t('common.cancel')}
          confirmLabel={t('trash.purge')}
          description={
            <>
              {t('trash.purgeWorkspaceWarning')}
              {purge.error !== null && (
                <span className="mt-3 block text-danger">{errorMessage(purge.error, t)}</span>
              )}
            </>
          }
          onConfirm={() =>
            purge.mutate(workspaceToPurge.id, { onSuccess: () => setWorkspaceToPurge(null) })
          }
          onOpenChange={(open) => {
            if (!open) {
              purge.reset();
              setWorkspaceToPurge(null);
            }
          }}
          open
          pending={purge.isPending}
          title={t('trash.purgeTitle', { name: workspaceToPurge.name })}
        />
      )}
    </Page>
  );
};
