import { TEMPLATE_NAME_MAX, type BoardTemplate, type WorkspaceId } from '@moodynote/shared-types';
import { Button, MenuAskItem, MenuItem } from '@moodynote/ui';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { errorMessage } from '../../lib/error-message';
import { InlineLoading } from '../../shell/app-loading';
import { List, ListRow, RowCell, RowLine, RowMenu, RowName, RowPicture } from '../../shell/list';
import { EmptySlip, Page, PageHeader, PageSection } from '../../shell/page';
import { QueryError } from '../../shell/query-error';
import { Miniature } from '../board/canvas/miniature';
import { useWorkspaces } from '../workspace/use-workspaces';
import {
  useDeleteTemplate,
  useRenameTemplate,
  useTemplateCards,
  useTemplates,
} from './use-templates';

const PREVIEW_SIZE = { width: 64, height: 44 } as const;

const TEMPLATE_COLUMNS =
  'grid-cols-[4rem_minmax(0,1fr)_2rem] sm:grid-cols-[4rem_minmax(0,1fr)_9rem_2.5rem]';

export const TemplatesScreen = () => {
  const { t } = useTranslation();
  const params = useParams<{ workspaceId: string }>();
  const workspaceId = params.workspaceId as WorkspaceId | undefined;
  const workspaces = useWorkspaces();
  const role = workspaces.data?.find((entry) => entry.id === workspaceId)?.role;
  const templates = useTemplates(workspaceId);

  return (
    <Page>
      <PageHeader count={templates.data?.length} title={t('templates.title')} />
      <PageSection>
        {templates.isPending && <InlineLoading />}
        {templates.isError && (
          <QueryError error={templates.error} onRetry={() => void templates.refetch()} />
        )}
        {templates.isSuccess && templates.data.length === 0 && (
          <EmptySlip>{t('templates.none')}</EmptySlip>
        )}
        {templates.isSuccess && templates.data.length > 0 && (
          <List
            columnClasses={TEMPLATE_COLUMNS}
            head={['', t('templates.template'), t('templates.savedOn'), '']}
            label={t('templates.title')}
          >
            {templates.data.map((template) => (
              <TemplateRow
                key={template.id}
                mayChange={role === 'owner' || role === 'editor'}
                template={template}
                workspaceId={workspaceId}
              />
            ))}
          </List>
        )}
      </PageSection>
    </Page>
  );
};

const TemplatePreview = ({
  template,
  workspaceId,
}: {
  template: BoardTemplate;
  workspaceId: WorkspaceId | undefined;
}) => {
  const cards = useTemplateCards(workspaceId, template.id);

  return (
    <RowPicture data-template-preview={cards.isSuccess ? 'drawn' : 'empty'}>
      {cards.data !== undefined && <Miniature elements={cards.data} {...PREVIEW_SIZE} />}
    </RowPicture>
  );
};

const TemplateRow = ({
  template,
  workspaceId,
  mayChange,
}: {
  template: BoardTemplate;
  workspaceId: WorkspaceId | undefined;
  mayChange: boolean;
}) => {
  const { t, i18n } = useTranslation();
  const rename = useRenameTemplate(workspaceId);
  const remove = useDeleteTemplate(workspaceId);
  const [draftName, setDraftName] = useState<string | null>(null);
  const savedDate = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' }).format(
    new Date(template.createdAt),
  );
  const mutationError = rename.error ?? remove.error;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const name = draftName?.trim() ?? '';
    if (name !== '' && name !== template.name) rename.mutate({ id: template.id, name });
    setDraftName(null);
  };

  return (
    <ListRow>
      <TemplatePreview template={template} workspaceId={workspaceId} />

      {draftName === null ? (
        <>
          <RowName name={template.name}>
            <RowLine>
              {t(`templates.kind.${template.kind}`)}
              <span className="sm:hidden"> · {savedDate}</span>
            </RowLine>
          </RowName>

          <RowCell
            className="hidden text-foreground-muted sm:block"
            column={t('templates.savedOn')}
          >
            {savedDate}
          </RowCell>

          {mayChange && (
            <RowMenu label={t('list.actions', { name: template.name })}>
              <MenuItem
                // A closing menu takes the focus back, so the field opens after it has closed.
                onSelect={() => window.setTimeout(() => setDraftName(template.name))}
              >
                {t('templates.rename')}
              </MenuItem>
              <MenuAskItem
                cancelLabel={t('common.cancel')}
                confirmLabel={t('common.delete')}
                danger
                detail={template.name}
                onConfirm={() => remove.mutate(template.id)}
                question={t('templates.deleteQuestion')}
              >
                {t('common.delete')}
              </MenuAskItem>
            </RowMenu>
          )}
        </>
      ) : (
        <form className="col-[2/-1] flex items-center gap-2" onSubmit={submit}>
          <input
            aria-label={t('templates.name')}
            autoFocus
            className="h-9 min-w-0 flex-1 rounded-item bg-field px-3 text-body shadow-well focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-accent"
            maxLength={TEMPLATE_NAME_MAX}
            onChange={(event) => setDraftName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') setDraftName(null);
            }}
            value={draftName}
          />
          <Button size="sm" type="submit" variant="secondary">
            {t('common.save')}
          </Button>
          <Button onClick={() => setDraftName(null)} size="sm" type="button" variant="ghost">
            {t('common.cancel')}
          </Button>
        </form>
      )}

      {mutationError !== null && (
        <p className="col-span-full pb-1 text-sm text-danger" role="alert">
          {errorMessage(mutationError, t)}
        </p>
      )}
    </ListRow>
  );
};
