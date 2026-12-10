import { OIDC_REFUSALS, type OidcRefusal } from '@moodynote/shared-types';
import { Button, TextField } from '@moodynote/ui';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage, fieldErrors } from '../../lib/error-message';
import { AppLoading } from '../../shell/app-loading';
import { AuthFrame, AuthNote, OrWithPassword, ProviderButton } from './auth-frame';
import { FirstRunScreen } from './first-run-screen';
import { useSession } from './session-store';
import { SignUpScreen } from './sign-up-screen';
import { useAuthCapabilities, useSignIn } from './use-auth';

const takeRefusal = (): OidcRefusal | null => {
  if (window.location.pathname !== '/login') return null;
  const reason = new URLSearchParams(window.location.search).get('oidc');
  window.history.replaceState(null, '', '/');
  return OIDC_REFUSALS.find((known) => known === reason) ?? null;
};

const buildOidcStartUrl = () =>
  `/api/auth/oidc/start?${new URLSearchParams({ next: `${window.location.pathname}${window.location.search}` }).toString()}`;

export const SignInScreen = () => {
  const { t } = useTranslation();
  const capabilities = useAuthCapabilities();
  const signIn = useSignIn();
  const isSessionExpired = useSession((state) => state.isExpired);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [registering, setRegistering] = useState(false);
  const [refusal] = useState(takeRefusal);
  const [withPassword, setWithPassword] = useState(false);

  const fields = fieldErrors(signIn.error, t);
  const instanceName = capabilities.data?.instanceName ?? t('app.name');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    signIn.mutate({ email, password });
  };

  if (capabilities.isPending) {
    return <AppLoading />;
  }

  if (capabilities.isError) {
    return (
      <AuthFrame instanceName={t('app.name')} title={t('status.unreachable')}>
        <p className="text-sm leading-relaxed text-foreground-muted">
          {t('status.unreachableHint')}
        </p>
      </AuthFrame>
    );
  }

  if (capabilities.data.requiresBootstrap) {
    return <FirstRunScreen />;
  }

  if (registering) {
    return <SignUpScreen instanceName={instanceName} onBack={() => setRegistering(false)} />;
  }

  const { oidcEnabled, registrationEnabled } = capabilities.data;
  const provider = capabilities.data.oidcProviderName ?? '';
  const formShown = !oidcEnabled || withPassword || refusal === 'unavailable';

  const notes = (
    <>
      {isSessionExpired && <AuthNote role="status">{t('auth.sessionExpired')}</AuthNote>}

      {refusal !== null && (
        <AuthNote role="alert" tilt={1.5}>
          {t(`auth.oidcRefused.${refusal}`, { provider })}
        </AuthNote>
      )}

      {(registrationEnabled || !oidcEnabled) && (
        <AuthNote tilt={isSessionExpired || refusal !== null ? 1 : -2}>
          {registrationEnabled ? (
            <>
              {t('auth.noAccount')}{' '}
              <button
                className="font-semibold underline underline-offset-2 transition-colors hover:text-accent"
                onClick={() => setRegistering(true)}
                type="button"
              >
                {t('auth.signUpLink')}
              </button>
            </>
          ) : (
            t('auth.registrationClosed')
          )}
        </AuthNote>
      )}
    </>
  );

  return (
    <AuthFrame
      instanceName={instanceName}
      notes={notes}
      title={t('auth.signIn')}
      titleShown={false}
    >
      {oidcEnabled && (
        <>
          <ProviderButton href={buildOidcStartUrl()} provider={provider} />
          <OrWithPassword onOpen={() => setWithPassword(true)} open={formShown} />
        </>
      )}

      {formShown && (
        <form className="flex flex-col gap-5" noValidate onSubmit={submit}>
          <TextField
            autoComplete="email"
            autoFocus={oidcEnabled}
            error={fields.email}
            inputMode="email"
            label={t('auth.email')}
            onChange={(event) => setEmail(event.target.value)}
            required
            type="email"
            value={email}
          />

          <TextField
            autoComplete="current-password"
            error={fields.password}
            label={t('auth.password')}
            onChange={(event) => setPassword(event.target.value)}
            required
            type="password"
            value={password}
          />

          {signIn.isError && Object.keys(fields).length === 0 && (
            <p className="text-sm text-danger" role="alert">
              {errorMessage(signIn.error, t)}
            </p>
          )}

          <Button
            className="mt-1 w-full"
            disabled={signIn.isPending}
            type="submit"
            variant={oidcEnabled ? 'secondary' : 'primary'}
          >
            {signIn.isPending ? t('common.working') : t('auth.signIn')}
          </Button>
        </form>
      )}
    </AuthFrame>
  );
};
