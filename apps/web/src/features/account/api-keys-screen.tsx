import type { ApiKey, ApiKeyCreated, ApiKeyScope } from '@moodynote/shared-types';
import { Button, MenuAskItem, Select, TextField, cn } from '@moodynote/ui';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage, fieldErrors } from '../../lib/error-message';
import { useRequiredFields } from '../../lib/use-required-fields';
import { InlineLoading } from '../../shell/app-loading';
import { List, ListRow, RowCell, RowLine, RowMenu, RowName } from '../../shell/list';
import { useListWords } from '../../shell/list-words';
import { EmptySlip, Page, PageHeader, PageSection } from '../../shell/page';
import { QueryError } from '../../shell/query-error';
import { useApiKeys, useCreateApiKey, useRevokeApiKey } from './use-api-keys';

const KEY_COLUMNS =
  'grid-cols-[minmax(0,1fr)_2rem] sm:grid-cols-[minmax(0,1fr)_9rem_6.5rem_2.5rem]';

export const ApiKeysScreen = () => {
  const { t } = useTranslation();
  const keys = useApiKeys();
  const create = useCreateApiKey();
  const revoke = useRevokeApiKey();
  const [name, setName] = useState('');
  const [scope, setScope] = useState<ApiKeyScope>('read');
  const [createdKey, setCreatedKey] = useState<ApiKeyCreated | null>(null);
  const [copied, setCopied] = useState(false);

  const createFieldErrors = fieldErrors(create.error, t);
  const requiredFields = useRequiredFields();
  const nameError = requiredFields.requiredError(name.trim() === '') ?? createFieldErrors.name;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (requiredFields.blocksSubmit(name.trim() === '')) return;
    create.mutate(
      { name: name.trim(), scope },
      {
        onSuccess: (key) => {
          setCreatedKey(key);
          setCopied(false);
          setName('');
        },
      },
    );
  };

  return (
    <Page>
      <PageHeader about={t('apiKeys.about')} count={keys.data?.length} title={t('apiKeys.title')} />

      <PageSection>
        <form
          className="mt-5 flex flex-wrap items-end gap-2"
          noValidate
          onSubmit={submit}
          ref={requiredFields.formRef}
        >
          <div className="min-w-48 flex-1">
            <TextField
              hideLabel
              invalid={nameError !== undefined}
              label={t('apiKeys.name')}
              maxLength={80}
              onChange={(event) => setName(event.target.value)}
              placeholder={t('apiKeys.name')}
              value={name}
            />
          </div>
          <div className="w-44">
            <Select
              hideLabel
              label={t('apiKeys.scopeLabel')}
              onChange={(event) => setScope(event.target.value as ApiKeyScope)}
              value={scope}
            >
              <option value="read">{t('apiKeys.scope.read')}</option>
              <option value="write">{t('apiKeys.scope.write')}</option>
            </Select>
          </div>
          <Button disabled={create.isPending} type="submit" variant="primary">
            {create.isPending ? t('common.working') : t('apiKeys.make')}
          </Button>
          {nameError !== undefined && (
            <p className="w-full px-1 text-sm text-danger" role="alert">
              {nameError}
            </p>
          )}
        </form>

        {(create.isError && Object.keys(createFieldErrors).length === 0) || revoke.isError ? (
          <p className="mt-3 px-1 text-sm text-danger" role="alert">
            {errorMessage(create.error ?? revoke.error, t)}
          </p>
        ) : null}

        {createdKey !== null && (
          <div className="mt-5 rounded-control bg-surface-muted p-3" role="status">
            <p className="text-sm text-foreground-muted">{t('apiKeys.shownOnce')}</p>
            <div className="mt-2 flex items-center gap-2">
              <code
                className={cn(
                  'min-w-0 flex-1 truncate rounded-item bg-surface px-2 py-1.5',
                  'font-mono text-sm',
                )}
              >
                {createdKey.secret}
              </code>
              <Button
                onClick={() =>
                  void navigator.clipboard.writeText(createdKey.secret).then(() => setCopied(true))
                }
                size="sm"
                variant="secondary"
              >
                {copied ? t('apiKeys.copied') : t('apiKeys.copy')}
              </Button>
              <Button onClick={() => setCreatedKey(null)} size="sm" variant="ghost">
                {t('common.close')}
              </Button>
            </div>
          </div>
        )}

        {keys.isPending && <InlineLoading />}
        {keys.isError && <QueryError error={keys.error} onRetry={() => void keys.refetch()} />}

        {keys.isSuccess && keys.data.length === 0 && createdKey === null && (
          <EmptySlip>{t('apiKeys.none')}</EmptySlip>
        )}
        {keys.isSuccess && keys.data.length > 0 && (
          <List
            columnClasses={KEY_COLUMNS}
            head={[t('apiKeys.key'), t('apiKeys.scopeLabel'), t('apiKeys.used'), '']}
            label={t('apiKeys.title')}
          >
            {keys.data.map((key) => (
              <KeyRow apiKey={key} key={key.id} onRevoke={() => revoke.mutate(key.id)} />
            ))}
          </List>
        )}
      </PageSection>
    </Page>
  );
};

const KeyRow = ({ apiKey, onRevoke }: { apiKey: ApiKey; onRevoke: () => void }) => {
  const { t } = useTranslation();
  const words = useListWords();
  const scopeName = t(`apiKeys.scope.${apiKey.scope}`);
  const lastUsed = apiKey.lastUsedAt === null ? null : new Date(apiKey.lastUsedAt);

  return (
    <ListRow>
      <RowName name={apiKey.name}>
        <RowLine className="font-mono text-xs">{`${apiKey.start}…`}</RowLine>
        <RowLine className="sm:hidden">
          {scopeName} ·{' '}
          {lastUsed === null
            ? t('apiKeys.neverUsed')
            : t('apiKeys.lastUsed', { date: words.day(lastUsed, false) })}
        </RowLine>
      </RowName>

      <RowCell className="hidden sm:block" column={t('apiKeys.scopeLabel')}>
        {scopeName}
      </RowCell>
      <RowCell className="hidden text-foreground-muted sm:block" column={t('apiKeys.used')}>
        {lastUsed === null ? t('apiKeys.never') : words.day(lastUsed)}
      </RowCell>

      <RowMenu label={t('list.actions', { name: apiKey.name })}>
        <MenuAskItem
          cancelLabel={t('common.cancel')}
          confirmLabel={t('apiKeys.revoke')}
          danger
          detail={apiKey.name}
          onConfirm={onRevoke}
          question={t('apiKeys.revokeQuestion')}
        >
          {t('apiKeys.revoke')}
        </MenuAskItem>
      </RowMenu>
    </ListRow>
  );
};
