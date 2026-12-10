import type { InstanceSettings } from '@moodynote/shared-types';
import { Button, Checkbox, TextField, cn } from '@moodynote/ui';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage, fieldErrors } from '../../lib/error-message';
import { AppLoading } from '../../shell/app-loading';
import {
  useCheckOidc,
  useOidcSettings,
  useSaveOidc,
  useSaveSmtp,
  useSetupAccess,
  useSetupEmail,
  useSmtpSettings,
  useInstanceSettings,
  useTestSmtp,
} from '../admin/use-admin';
import { AuthFrame, StepMarker } from './auth-frame';
import { FIRST_RUN_STEPS } from './first-run-screen';

export const SetupScreen = ({ settings }: { settings: InstanceSettings }) => {
  const [hasGoneBack, setHasGoneBack] = useState(false);

  if (settings.setupStep === 'access' || hasGoneBack) {
    return <AccessStep onDone={() => setHasGoneBack(false)} settings={settings} />;
  }
  return <EmailStep onBack={() => setHasGoneBack(true)} settings={settings} />;
};

export const SetupGate = ({ isAdmin, children }: { isAdmin: boolean; children: ReactNode }) => {
  const settings = useInstanceSettings({ enabled: isAdmin });

  if (!isAdmin) return children;
  if (settings.isPending) return <AppLoading />;
  const step = settings.data?.setupStep;
  if (settings.data !== undefined && (step === 'access' || step === 'email')) {
    return <SetupScreen settings={settings.data} />;
  }
  return children;
};

const Choice = ({
  name,
  label,
  checked,
  onChoose,
}: {
  name: string;
  label: string;
  checked: boolean;
  onChoose: () => void;
}) => (
  <label
    className={cn(
      'flex h-12 flex-1 cursor-pointer items-center gap-2.5 rounded-control bg-field px-3.5 text-body',
      'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent',
      checked ? 'shadow-[inset_0_0_0_2px_var(--color-foreground)]' : 'shadow-well',
    )}
  >
    <input
      checked={checked}
      className="size-4 accent-foreground"
      name={name}
      onChange={onChoose}
      type="radio"
    />
    {label}
  </label>
);

const Question = ({ legend, children }: { legend: string; children: ReactNode }) => (
  <fieldset>
    <legend className="mb-2 px-1 text-sm text-foreground-muted">{legend}</legend>
    <div className="flex gap-2.5">{children}</div>
  </fieldset>
);

const NAME_EXAMPLE = 'Acme';

const AccessStep = ({ settings, onDone }: { settings: InstanceSettings; onDone: () => void }) => {
  const { t } = useTranslation();
  const oidc = useOidcSettings();
  const saveOidc = useSaveOidc();
  const check = useCheckOidc();
  const access = useSetupAccess();

  const [isRegistrationOpen, setRegistrationOpen] = useState(settings.registrationEnabled);
  const [isOidcEnabled, setOidcEnabled] = useState(settings.oidcEnabled);
  const [providerName, setProviderName] = useState('');
  const [issuerUrl, setIssuerUrl] = useState('');
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const saved = oidc.data?.settings;
    if (saved === undefined || saved === null) return;
    setProviderName(saved.providerName);
    setIssuerUrl(saved.issuerUrl);
    setClientId(saved.clientId);
  }, [oidc.data]);

  if (oidc.isPending) return <AppLoading />;

  const issuer = issuerUrl.trim();
  const isIssuerFound = check.data?.found === true && check.variables === issuer;
  const typedProviderName = providerName.trim();
  const fields = fieldErrors(saveOidc.error, t);
  const working = saveOidc.isPending || access.isPending;
  const failure = access.error ?? (Object.keys(fields).length === 0 ? saveOidc.error : null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const answer = () =>
      access.mutate(
        { registrationEnabled: isRegistrationOpen, oidcEnabled: isOidcEnabled },
        { onSuccess: onDone },
      );
    if (!isOidcEnabled) {
      answer();
      return;
    }
    // Saved disabled: the access answer is what enables it.
    saveOidc.mutate(
      {
        enabled: false,
        providerName,
        issuerUrl: issuer,
        clientId,
        ...(clientSecret === '' ? {} : { clientSecret }),
      },
      { onSuccess: answer },
    );
  };

  const redirectUrl = oidc.data?.redirectUrl ?? '';

  return (
    <AuthFrame
      cardCount={3}
      instanceName={settings.instanceName}
      step={<StepMarker current={3} total={FIRST_RUN_STEPS} />}
      title={t('setup.accessTitle')}
      wide
    >
      <form className="flex flex-col gap-5" noValidate onSubmit={submit}>
        <Question legend={t('setup.accounts')}>
          <Choice
            checked={!isRegistrationOpen}
            label={t('setup.inviteOnly')}
            name="accounts"
            onChoose={() => setRegistrationOpen(false)}
          />
          <Choice
            checked={isRegistrationOpen}
            label={t('setup.anyone')}
            name="accounts"
            onChoose={() => setRegistrationOpen(true)}
          />
        </Question>

        <Question legend={t('setup.provider')}>
          <Choice
            checked={!isOidcEnabled}
            label={t('setup.none')}
            name="provider"
            onChoose={() => setOidcEnabled(false)}
          />
          <Choice
            checked={isOidcEnabled}
            label={t('setup.oidc')}
            name="provider"
            onChoose={() => setOidcEnabled(true)}
          />
        </Question>

        {isOidcEnabled && (
          <div className="flex flex-col gap-4">
            <TextField
              error={fields.providerName}
              hint={t('adminOidc.nameHint', {
                button: t('auth.withProvider', {
                  provider: typedProviderName === '' ? NAME_EXAMPLE : typedProviderName,
                }),
              })}
              label={t('adminOidc.name')}
              onChange={(event) => setProviderName(event.target.value)}
              placeholder={NAME_EXAMPLE}
              required
              value={providerName}
            />
            <TextField
              error={fields.issuerUrl}
              label={t('adminOidc.issuer')}
              onChange={(event) => setIssuerUrl(event.target.value)}
              placeholder="https://id.example.com"
              required
              type="url"
              value={issuerUrl}
            />
            <div className="grid grid-cols-2 gap-3">
              <TextField
                autoComplete="off"
                error={fields.clientId}
                label={t('adminOidc.clientId')}
                onChange={(event) => setClientId(event.target.value)}
                required
                value={clientId}
              />
              <TextField
                autoComplete="new-password"
                error={fields.clientSecret}
                label={t('adminOidc.clientSecret')}
                onChange={(event) => setClientSecret(event.target.value)}
                placeholder={
                  oidc.data?.settings?.hasClientSecret === true ? t('adminOidc.saved') : undefined
                }
                required
                type="password"
                value={clientSecret}
              />
            </div>
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <TextField
                  className="w-full font-mono text-[0.8125rem]"
                  label={t('adminOidc.redirectUrl')}
                  readOnly
                  value={redirectUrl}
                />
              </div>
              <Button
                onClick={() =>
                  void navigator.clipboard.writeText(redirectUrl).then(() => setCopied(true))
                }
                type="button"
                variant="secondary"
              >
                {copied ? t('adminOidc.copied') : t('adminOidc.copy')}
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                disabled={check.isPending || issuer === ''}
                onClick={() => check.mutate(issuer)}
                type="button"
                variant="secondary"
              >
                {check.isPending ? t('common.working') : t('adminOidc.check')}
              </Button>
              {check.data !== undefined && check.variables === issuer && (
                <p
                  className={cn('text-sm', check.data.found ? 'text-accent' : 'text-danger')}
                  role="status"
                >
                  {check.data.found ? t('setup.providerAnswered') : check.data.detail}
                </p>
              )}
            </div>
          </div>
        )}

        {failure !== null && (
          <p className="text-sm text-danger" role="alert">
            {errorMessage(failure, t)}
          </p>
        )}

        <Button
          className="mt-3 w-full"
          disabled={working || (isOidcEnabled && !isIssuerFound)}
          type="submit"
          variant="primary"
        >
          {working ? t('common.working') : t('common.continue')}
        </Button>
      </form>
    </AuthFrame>
  );
};

const EmailStep = ({ settings, onBack }: { settings: InstanceSettings; onBack: () => void }) => {
  const { t } = useTranslation();
  const smtp = useSmtpSettings();
  const save = useSaveSmtp();
  const test = useTestSmtp();
  const setupEmail = useSetupEmail();

  const [host, setHost] = useState('');
  const [port, setPort] = useState('587');
  const [secure, setSecure] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [fromAddress, setFromAddress] = useState('');

  useEffect(() => {
    if (!smtp.isSuccess || smtp.data === null) return;
    setHost(smtp.data.host);
    setPort(String(smtp.data.port));
    setSecure(smtp.data.secure);
    setUsername(smtp.data.username ?? '');
    setFromAddress(smtp.data.fromAddress);
  }, [smtp.isSuccess, smtp.data]);

  if (smtp.isPending) return <AppLoading />;

  const fields = fieldErrors(save.error, t);
  const hasTestPassed = test.data?.error === null;
  const working = save.isPending || test.isPending || setupEmail.isPending;

  const editResettingTest = (setField: (value: string) => void) => (value: string) => {
    test.reset();
    setField(value);
  };

  const sendTest = () => {
    test.reset();
    save.mutate(
      {
        host,
        port: Number(port),
        secure,
        username: username === '' ? null : username,
        ...(password === '' ? {} : { password }),
        fromAddress,
      },
      {
        onSuccess: () => {
          setPassword('');
          test.mutate();
        },
      },
    );
  };

  const failure = setupEmail.error ?? (Object.keys(fields).length === 0 ? save.error : null);

  return (
    <AuthFrame
      cardCount={4}
      instanceName={settings.instanceName}
      step={<StepMarker current={4} total={FIRST_RUN_STEPS} />}
      title={t('setup.emailTitle')}
      wide
    >
      <form
        className="flex flex-col gap-5"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          setupEmail.mutate({ postponed: false });
        }}
      >
        <div className="grid grid-cols-[1fr_6rem] gap-3">
          <TextField
            error={fields.host}
            label={t('adminEmail.host')}
            onChange={(event) => editResettingTest(setHost)(event.target.value)}
            placeholder="smtp.example.com"
            required
            value={host}
          />
          <TextField
            error={fields.port}
            inputMode="numeric"
            label={t('adminEmail.port')}
            max={65535}
            min={1}
            onChange={(event) => editResettingTest(setPort)(event.target.value)}
            required
            type="number"
            value={port}
          />
        </div>
        <Checkbox
          checked={secure}
          label={t('adminEmail.secure')}
          onChange={(event) => {
            test.reset();
            setSecure(event.target.checked);
          }}
        />
        <TextField
          autoComplete="off"
          error={fields.username}
          label={t('adminEmail.username')}
          onChange={(event) => editResettingTest(setUsername)(event.target.value)}
          value={username}
        />
        <TextField
          autoComplete="new-password"
          error={fields.password}
          label={t('adminEmail.password')}
          onChange={(event) => editResettingTest(setPassword)(event.target.value)}
          placeholder={smtp.data?.hasPassword === true ? t('adminEmail.passwordSaved') : undefined}
          type="password"
          value={password}
        />
        <TextField
          error={fields.fromAddress}
          label={t('adminEmail.from')}
          onChange={(event) => editResettingTest(setFromAddress)(event.target.value)}
          placeholder="studio@example.com"
          required
          type="email"
          value={fromAddress}
        />

        <div className="flex flex-wrap items-center gap-3">
          <Button disabled={working} onClick={sendTest} type="button" variant="secondary">
            {save.isPending || test.isPending ? t('common.working') : t('adminEmail.test')}
          </Button>
          {test.data !== undefined && (
            <p
              className={cn('text-sm', test.data.error === null ? 'text-accent' : 'text-danger')}
              role="status"
            >
              {test.data.error ?? t('adminEmail.testSent', { to: test.data.sentTo })}
            </p>
          )}
        </div>

        {failure !== null && (
          <p className="text-sm text-danger" role="alert">
            {errorMessage(failure, t)}
          </p>
        )}

        <div className="mt-3 flex items-center gap-1">
          <Button disabled={working} onClick={onBack} type="button" variant="ghost">
            {t('common.back')}
          </Button>
          <Button
            disabled={working}
            onClick={() => setupEmail.mutate({ postponed: true })}
            type="button"
            variant="ghost"
          >
            {t('setup.later')}
          </Button>
          <Button
            className="ml-2 flex-1"
            disabled={working || !hasTestPassed}
            type="submit"
            variant="primary"
          >
            {setupEmail.isPending ? t('common.working') : t('common.continue')}
          </Button>
        </div>
      </form>
    </AuthFrame>
  );
};
