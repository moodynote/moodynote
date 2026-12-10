import type { SmtpSettingsUpdate } from '@moodynote/shared-types';
import { Button, Checkbox, TextField } from '@moodynote/ui';
import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage, fieldErrors } from '../../lib/error-message';
import { InlineLoading } from '../../shell/app-loading';
import { useSavedNotice } from '../../shell/page';
import { QueryError } from '../../shell/query-error';
import { Setting, SettingFoot } from '../../shell/setting';
import { useSaveSmtp, useSmtpSettings, useTestSmtp } from './use-admin';

const FIELD_WIDTH = 'sm:max-w-[22.5rem]';

export const AdminEmailSettings = () => {
  const { t } = useTranslation();
  const showSavedNotice = useSavedNotice();
  const smtp = useSmtpSettings();
  const save = useSaveSmtp();
  const test = useTestSmtp();

  const [host, setHost] = useState('');
  const [port, setPort] = useState('587');
  const [secure, setSecure] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [fromAddress, setFromAddress] = useState('');
  const [isTesting, setIsTesting] = useState(false);

  useEffect(() => {
    if (!smtp.isSuccess || smtp.data === null) return;
    setHost(smtp.data.host);
    setPort(String(smtp.data.port));
    setSecure(smtp.data.secure);
    setUsername(smtp.data.username ?? '');
    setFromAddress(smtp.data.fromAddress);
  }, [smtp.isSuccess, smtp.data]);

  if (smtp.isPending) return <InlineLoading />;
  if (smtp.isError) return <QueryError error={smtp.error} onRetry={() => void smtp.refetch()} />;

  const isConfigured = smtp.data !== null;
  const saveFieldErrors = fieldErrors(save.error, t);

  const isBusy = save.isPending || test.isPending;
  const buildSettingsUpdate = (): SmtpSettingsUpdate => ({
    host,
    port: Number(port),
    secure,
    username: username === '' ? null : username,
    ...(password === '' ? {} : { password }),
    fromAddress,
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    test.reset();
    save.mutate(buildSettingsUpdate(), {
      onSuccess: () => {
        setPassword('');
        showSavedNotice();
      },
    });
  };

  const isUnchanged =
    smtp.data !== null &&
    smtp.data.host === host &&
    String(smtp.data.port) === port &&
    smtp.data.secure === secure &&
    (smtp.data.username ?? '') === username &&
    smtp.data.fromAddress === fromAddress &&
    password === '';

  const sendTest = () => {
    test.reset();
    setIsTesting(true);
    const runTest = () => {
      test.mutate(undefined, { onSettled: () => setIsTesting(false) });
    };
    if (isUnchanged) {
      runTest();
      return;
    }
    save.mutate(buildSettingsUpdate(), {
      onSuccess: () => {
        setPassword('');
        showSavedNotice();
        runTest();
      },
      onError: () => setIsTesting(false),
    });
  };

  return (
    <form noValidate onSubmit={submit}>
      <Setting labelsField name={t('adminEmail.host')}>
        {(id) => (
          <div className={FIELD_WIDTH}>
            <TextField
              error={saveFieldErrors.host}
              id={id}
              onChange={(event) => setHost(event.target.value)}
              placeholder="smtp.example.com"
              required
              value={host}
            />
          </div>
        )}
      </Setting>

      <Setting about={t('adminEmail.secureHint')} labelsField name={t('adminEmail.port')}>
        {(id) => (
          <div className="flex items-start gap-5">
            <TextField
              className="w-30"
              error={saveFieldErrors.port}
              id={id}
              inputMode="numeric"
              max={65535}
              min={1}
              onChange={(event) => setPort(event.target.value)}
              required
              type="number"
              value={port}
            />
            <div className="flex h-11 items-center">
              <Checkbox
                checked={secure}
                label={t('adminEmail.secure')}
                onChange={(event) => setSecure(event.target.checked)}
              />
            </div>
          </div>
        )}
      </Setting>

      <Setting labelsField name={t('adminEmail.username')}>
        {(id) => (
          <div className={FIELD_WIDTH}>
            <TextField
              autoComplete="off"
              error={saveFieldErrors.username}
              id={id}
              onChange={(event) => setUsername(event.target.value)}
              value={username}
            />
          </div>
        )}
      </Setting>

      <Setting labelsField name={t('adminEmail.password')}>
        {(id) => (
          <div className={FIELD_WIDTH}>
            <TextField
              autoComplete="new-password"
              error={saveFieldErrors.password}
              id={id}
              onChange={(event) => setPassword(event.target.value)}
              placeholder={
                smtp.data?.hasPassword === true ? t('adminEmail.passwordSaved') : undefined
              }
              type="password"
              value={password}
            />
          </div>
        )}
      </Setting>

      <Setting labelsField name={t('adminEmail.from')}>
        {(id) => (
          <div className={FIELD_WIDTH}>
            <TextField
              error={saveFieldErrors.fromAddress}
              id={id}
              onChange={(event) => setFromAddress(event.target.value)}
              placeholder="moodynote@example.com"
              required
              type="email"
              value={fromAddress}
            />
          </div>
        )}
      </Setting>

      <SettingFoot>
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={isBusy} type="submit" variant="primary">
            {save.isPending && !isTesting ? t('common.working') : t('common.save')}
          </Button>
          <Button disabled={isBusy} onClick={sendTest} type="button" variant="secondary">
            {isTesting ? t('common.working') : t('adminEmail.test')}
          </Button>
          {isConfigured && (
            <Button
              disabled={isBusy}
              onClick={() => {
                test.reset();
                save.mutate(null, { onSuccess: showSavedNotice });
              }}
              type="button"
              variant="ghost"
            >
              {t('adminEmail.remove')}
            </Button>
          )}
        </div>

        {save.isError && Object.keys(saveFieldErrors).length === 0 && (
          <p className="text-sm text-danger" role="alert">
            {errorMessage(save.error, t)}
          </p>
        )}
        {test.data !== undefined && (
          <p
            className={
              test.data.error === null ? 'text-sm text-foreground-muted' : 'text-sm text-danger'
            }
            role="status"
          >
            {test.data.error ?? t('adminEmail.testSent', { to: test.data.sentTo })}
          </p>
        )}
      </SettingFoot>
    </form>
  );
};
