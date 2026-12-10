import {
  WEBHOOK_EVENTS,
  WEBHOOK_FORMATS,
  type Webhook,
  type WebhookCreated,
  type WebhookEvent,
  type WebhookFormat,
  type WebhookTest,
  type WorkspaceId,
} from '@moodynote/shared-types';
import { Button, Checkbox, MenuAskItem, MenuItem, Select, TextField, cn } from '@moodynote/ui';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router';
import { errorMessage, fieldErrors } from '../../lib/error-message';
import { useRequiredFields } from '../../lib/use-required-fields';
import { InlineLoading } from '../../shell/app-loading';
import { List, ListRow, RowCell, RowLine, RowMenu, RowName } from '../../shell/list';
import { useListWords } from '../../shell/list-words';
import { EmptySlip, InlinePanel, Page, PageHeader, PageSection } from '../../shell/page';
import { QueryError } from '../../shell/query-error';
import {
  useCreateWebhook,
  useRemoveWebhook,
  useTestWebhook,
  useUpdateWebhook,
  useWebhooks,
} from './use-webhooks';

const WEBHOOK_COLUMNS =
  'grid-cols-[minmax(0,1fr)_2rem] sm:grid-cols-[minmax(0,1fr)_6.5rem_10.5rem_2.5rem]';

export const WebhooksScreen = () => {
  const { t } = useTranslation();
  const params = useParams<{ workspaceId: string }>();
  const workspaceId = params.workspaceId as WorkspaceId | undefined;
  const webhooks = useWebhooks(workspaceId);
  const [isAdding, setIsAdding] = useState(false);
  const [createdWebhook, setCreatedWebhook] = useState<WebhookCreated | null>(null);

  return (
    <Page>
      <PageHeader
        about={t('webhooks.about')}
        action={
          webhooks.isSuccess && (
            <Button
              onClick={() => setIsAdding((wasAdding) => !wasAdding)}
              size="sm"
              variant="secondary"
            >
              {isAdding ? t('common.cancel') : t('webhooks.add')}
            </Button>
          )
        }
        count={webhooks.data?.length}
        title={t('webhooks.title')}
      />
      <PageSection>
        {isAdding && (
          <AddWebhook
            onCreated={(webhook) => {
              setCreatedWebhook(webhook);
              setIsAdding(false);
            }}
            workspaceId={workspaceId}
          />
        )}
        {createdWebhook?.secret != null && (
          <SecretSlip onClose={() => setCreatedWebhook(null)} secret={createdWebhook.secret} />
        )}
        {webhooks.isPending && <InlineLoading />}
        {webhooks.isError && (
          <QueryError error={webhooks.error} onRetry={() => void webhooks.refetch()} />
        )}
        {webhooks.isSuccess && webhooks.data.length === 0 && (
          <EmptySlip>{t('webhooks.none')}</EmptySlip>
        )}
        {webhooks.isSuccess && webhooks.data.length > 0 && (
          <List
            columnClasses={WEBHOOK_COLUMNS}
            head={[t('webhooks.webhook'), t('webhooks.status'), t('webhooks.sent'), '']}
            label={t('webhooks.title')}
          >
            {webhooks.data.map((webhook) => (
              <WebhookRow key={webhook.id} webhook={webhook} workspaceId={workspaceId} />
            ))}
          </List>
        )}
      </PageSection>
    </Page>
  );
};

const SecretSlip = ({ secret, onClose }: { secret: string; onClose: () => void }) => {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  return (
    <div className="mt-5 rounded-control bg-surface-muted p-3" role="status">
      <p className="text-sm text-foreground-muted">{t('webhooks.secretOnce')}</p>
      <div className="mt-2 flex items-center gap-2">
        <code className="min-w-0 flex-1 truncate rounded-item bg-surface px-2 py-1.5 font-mono text-sm">
          {secret}
        </code>
        <Button
          onClick={() => void navigator.clipboard.writeText(secret).then(() => setCopied(true))}
          size="sm"
          variant="secondary"
        >
          {copied ? t('webhooks.copied') : t('webhooks.copy')}
        </Button>
        <Button onClick={onClose} size="sm" variant="ghost">
          {t('common.close')}
        </Button>
      </div>
    </div>
  );
};

const WebhookRow = ({
  webhook,
  workspaceId,
}: {
  webhook: Webhook;
  workspaceId: WorkspaceId | undefined;
}) => {
  const { t } = useTranslation();
  const words = useListWords();
  const update = useUpdateWebhook(workspaceId);
  const remove = useRemoveWebhook(workspaceId);
  const test = useTestWebhook(workspaceId);
  const [testResult, setTestResult] = useState<WebhookTest | null>(null);

  const lastSentAt = webhook.lastDeliveredAt === null ? null : new Date(webhook.lastDeliveredAt);
  const mutationError = update.error ?? remove.error ?? test.error;

  return (
    <ListRow>
      <RowName muted={webhook.state !== 'active'} name={webhook.name}>
        <RowLine>{`${webhook.host} · ${t(`webhooks.formats.${webhook.format}`)}`}</RowLine>
        <RowLine>{webhook.events.map((event) => t(`webhooks.event.${event}`)).join(', ')}</RowLine>
        {webhook.state === 'failing' && (
          <RowLine className="whitespace-normal text-danger">
            {t('webhooks.failing', { error: webhook.lastError ?? '' })}
          </RowLine>
        )}
        {webhook.state === 'paused' && (
          <RowLine className="sm:hidden">{t('webhooks.state.paused')}</RowLine>
        )}
        {webhook.state === 'active' && lastSentAt !== null && (
          <RowLine className="sm:hidden">
            {t('webhooks.lastDelivered', { date: words.at(lastSentAt, false) })}
          </RowLine>
        )}
      </RowName>

      <RowCell
        className={cn(
          'hidden sm:block',
          webhook.state === 'failing' && 'text-danger',
          webhook.state === 'paused' && 'text-foreground-muted',
        )}
        column={t('webhooks.status')}
      >
        {t(`webhooks.state.${webhook.state}`)}
      </RowCell>
      {lastSentAt === null ? (
        <span aria-hidden className="hidden sm:block" />
      ) : (
        <RowCell className="hidden text-foreground-muted sm:block" column={t('webhooks.sent')}>
          {words.at(lastSentAt)}
        </RowCell>
      )}

      <RowMenu label={t('list.actions', { name: webhook.name })}>
        <MenuItem
          onSelect={() => {
            setTestResult(null);
            test.mutate(webhook.id, { onSuccess: setTestResult });
          }}
        >
          {t('webhooks.test')}
        </MenuItem>
        <MenuItem
          onSelect={() =>
            update.mutate({ id: webhook.id, change: { paused: webhook.state === 'active' } })
          }
        >
          {webhook.state === 'active' ? t('webhooks.pause') : t('webhooks.resume')}
        </MenuItem>
        <MenuAskItem
          cancelLabel={t('common.cancel')}
          confirmLabel={t('webhooks.remove')}
          danger
          detail={webhook.name}
          onConfirm={() => remove.mutate(webhook.id)}
          question={t('webhooks.removeQuestion')}
        >
          {t('webhooks.remove')}
        </MenuAskItem>
      </RowMenu>

      {(test.isPending || testResult !== null) && (
        <p
          className={cn(
            'col-span-full pb-2 text-sm',
            testResult === null || testResult.delivered ? 'text-foreground-muted' : 'text-danger',
          )}
          role="status"
        >
          {testResult === null ? t('webhooks.testing') : testResult.detail}
        </p>
      )}
      {mutationError !== null && (
        <p className="col-span-full pb-2 text-sm text-danger" role="alert">
          {errorMessage(mutationError, t)}
        </p>
      )}
    </ListRow>
  );
};

const AddWebhook = ({
  workspaceId,
  onCreated,
}: {
  workspaceId: WorkspaceId | undefined;
  onCreated: (made: WebhookCreated) => void;
}) => {
  const { t } = useTranslation();
  const create = useCreateWebhook(workspaceId);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [format, setFormat] = useState<WebhookFormat>('discord');
  const [events, setEvents] = useState<WebhookEvent[]>([...WEBHOOK_EVENTS]);
  const errorsByField = fieldErrors(create.error, t);
  const requiredFields = useRequiredFields();
  const isNameEmpty = name.trim() === '';
  const isUrlEmpty = url.trim() === '';
  const hasNoEvents = events.length === 0;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (requiredFields.blocksSubmit(isNameEmpty, isUrlEmpty, hasNoEvents)) return;
    create.mutate({ name: name.trim(), url: url.trim(), format, events }, { onSuccess: onCreated });
  };

  const toggleEvent = (webhookEvent: WebhookEvent, isChecked: boolean) =>
    setEvents((currentEvents) =>
      isChecked
        ? WEBHOOK_EVENTS.filter((each) => each === webhookEvent || currentEvents.includes(each))
        : currentEvents.filter((each) => each !== webhookEvent),
    );

  return (
    <InlinePanel>
      <form className="grid gap-4" noValidate onSubmit={submit} ref={requiredFields.formRef}>
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-48 flex-1">
            <TextField
              autoFocus
              error={requiredFields.requiredError(isNameEmpty) ?? errorsByField.name}
              label={t('webhooks.name')}
              maxLength={80}
              onChange={(change) => setName(change.target.value)}
              value={name}
            />
          </div>
          <Select
            label={t('webhooks.format')}
            onChange={(change) => setFormat(change.target.value as WebhookFormat)}
            value={format}
          >
            {WEBHOOK_FORMATS.map((each) => (
              <option key={each} value={each}>
                {t(`webhooks.formats.${each}`)}
              </option>
            ))}
          </Select>
        </div>
        <TextField
          error={requiredFields.requiredError(isUrlEmpty) ?? errorsByField.url}
          inputMode="url"
          label={t('webhooks.url')}
          maxLength={2048}
          onChange={(change) => setUrl(change.target.value)}
          placeholder="https://"
          value={url}
        />
        <fieldset className="grid gap-2">
          <legend className="mb-2 text-sm font-medium">{t('webhooks.events')}</legend>
          {WEBHOOK_EVENTS.map((each) => (
            <Checkbox
              checked={events.includes(each)}
              key={each}
              label={t(`webhooks.event.${each}`)}
              onChange={(change) => toggleEvent(each, change.target.checked)}
            />
          ))}
          {requiredFields.requiredError(hasNoEvents) !== undefined && (
            <p className="text-sm text-danger" role="alert">
              {t('webhooks.noEvents')}
            </p>
          )}
        </fieldset>
        <div>
          <Button disabled={create.isPending} type="submit" variant="primary">
            {create.isPending ? t('common.working') : t('webhooks.add')}
          </Button>
        </div>
        {create.isError && Object.keys(errorsByField).length === 0 && (
          <p className="text-sm text-danger" role="alert">
            {errorMessage(create.error, t)}
          </p>
        )}
      </form>
    </InlinePanel>
  );
};
