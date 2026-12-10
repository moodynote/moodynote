import { Button, Checkbox, TextField, cn } from '@moodynote/ui';
import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage, fieldErrors } from '../../lib/error-message';
import { useRequiredFields } from '../../lib/use-required-fields';
import { InlineLoading } from '../../shell/app-loading';
import { useSavedNotice } from '../../shell/page';
import { QueryError } from '../../shell/query-error';
import { Setting, SettingFoot } from '../../shell/setting';
import { useCheckOidc, useOidcSettings, useSaveOidc } from './use-admin';

const PROVIDER_NAME_EXAMPLE = 'Acme';

const FIELD_WIDTH = 'sm:max-w-[22.5rem]';

export const AdminOidcSettings = () => {
  const { t } = useTranslation();
  const showSavedNotice = useSavedNotice();
  const oidc = useOidcSettings();
  const save = useSaveOidc();
  const check = useCheckOidc();
  const requiredFields = useRequiredFields();

  const [enabled, setEnabled] = useState(false);
  const [providerName, setProviderName] = useState('');
  const [issuerUrl, setIssuerUrl] = useState('');
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const settings = oidc.data?.settings;
    if (settings === undefined || settings === null) return;
    setEnabled(settings.enabled);
    setProviderName(settings.providerName);
    setIssuerUrl(settings.issuerUrl);
    setClientId(settings.clientId);
  }, [oidc.data]);

  if (oidc.isPending) return <InlineLoading />;
  if (oidc.isError) return <QueryError error={oidc.error} onRetry={() => void oidc.refetch()} />;

  const isConfigured = oidc.data.settings !== null;
  const saveFieldErrors = fieldErrors(save.error, t);
  const trimmedProviderName = providerName.trim();
  const isIssuerUrlMissing = issuerUrl.trim() === '';

  const submit = (event: FormEvent) => {
    event.preventDefault();
    check.reset();
    save.mutate(
      {
        enabled,
        providerName,
        issuerUrl: issuerUrl.trim(),
        clientId,
        ...(clientSecret === '' ? {} : { clientSecret }),
      },
      {
        onSuccess: () => {
          setClientSecret('');
          showSavedNotice();
        },
      },
    );
  };

  const removeProvider = () => {
    check.reset();
    save.mutate(null, {
      onSuccess: () => {
        setEnabled(false);
        setProviderName('');
        setIssuerUrl('');
        setClientId('');
        showSavedNotice();
      },
    });
  };

  return (
    <form noValidate onSubmit={submit} ref={requiredFields.formRef}>
      <Setting about={t('adminOidc.about')} labelsField name={t('adminOidc.name')}>
        {(id) => (
          <div className={FIELD_WIDTH}>
            <TextField
              error={saveFieldErrors.providerName}
              hint={t('adminOidc.nameHint', {
                button: t('auth.withProvider', {
                  provider:
                    trimmedProviderName === '' ? PROVIDER_NAME_EXAMPLE : trimmedProviderName,
                }),
              })}
              id={id}
              onChange={(event) => setProviderName(event.target.value)}
              placeholder={PROVIDER_NAME_EXAMPLE}
              required
              value={providerName}
            />
          </div>
        )}
      </Setting>

      <Setting about={t('adminOidc.issuerHint')} labelsField name={t('adminOidc.issuer')}>
        {(id) => (
          <div className={FIELD_WIDTH}>
            <TextField
              error={requiredFields.requiredError(isIssuerUrlMissing) ?? saveFieldErrors.issuerUrl}
              id={id}
              onChange={(event) => setIssuerUrl(event.target.value)}
              placeholder="https://auth.example.com/application/o/moodynote/"
              required
              type="url"
              value={issuerUrl}
            />
          </div>
        )}
      </Setting>

      <Setting labelsField name={t('adminOidc.clientId')}>
        {(id) => (
          <div className={FIELD_WIDTH}>
            <TextField
              autoComplete="off"
              error={saveFieldErrors.clientId}
              id={id}
              onChange={(event) => setClientId(event.target.value)}
              required
              value={clientId}
            />
          </div>
        )}
      </Setting>

      <Setting labelsField name={t('adminOidc.clientSecret')}>
        {(id) => (
          <div className={FIELD_WIDTH}>
            <TextField
              autoComplete="new-password"
              error={saveFieldErrors.clientSecret}
              id={id}
              onChange={(event) => setClientSecret(event.target.value)}
              placeholder={
                oidc.data.settings?.hasClientSecret === true ? t('adminOidc.saved') : undefined
              }
              required={!isConfigured}
              type="password"
              value={clientSecret}
            />
          </div>
        )}
      </Setting>

      <Setting about={t('adminOidc.redirectHint')} labelsField name={t('adminOidc.redirectUrl')}>
        {(id) => (
          <div className="flex items-start gap-2">
            <div className={cn('min-w-0 flex-1', FIELD_WIDTH)}>
              <TextField id={id} readOnly value={oidc.data.redirectUrl} />
            </div>
            <Button
              className="shrink-0"
              onClick={() =>
                void navigator.clipboard
                  .writeText(oidc.data.redirectUrl)
                  .then(() => setCopied(true))
              }
              type="button"
              variant="secondary"
            >
              {copied ? t('adminOidc.copied') : t('adminOidc.copy')}
            </Button>
          </div>
        )}
      </Setting>

      <SettingFoot>
        <Checkbox
          checked={enabled}
          label={t('adminOidc.enabled')}
          onChange={(event) => setEnabled(event.target.checked)}
        />

        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={save.isPending} type="submit" variant="primary">
            {save.isPending ? t('common.working') : t('common.save')}
          </Button>
          <Button
            disabled={check.isPending}
            onClick={() => {
              if (!requiredFields.blocksSubmit(isIssuerUrlMissing)) check.mutate(issuerUrl.trim());
            }}
            type="button"
            variant="secondary"
          >
            {check.isPending ? t('common.working') : t('adminOidc.check')}
          </Button>
          {isConfigured && (
            <Button
              disabled={save.isPending}
              onClick={removeProvider}
              type="button"
              variant="ghost"
            >
              {t('common.remove')}
            </Button>
          )}
        </div>

        {save.isError && Object.keys(saveFieldErrors).length === 0 && (
          <p className="text-sm text-danger" role="alert">
            {errorMessage(save.error, t)}
          </p>
        )}
        {check.data !== undefined && (
          <p
            className={check.data.found ? 'text-sm text-foreground-muted' : 'text-sm text-danger'}
            role="status"
          >
            {check.data.detail}
          </p>
        )}
        {check.isError && (
          <p className="text-sm text-danger" role="alert">
            {errorMessage(check.error, t)}
          </p>
        )}
      </SettingFoot>
    </form>
  );
};
