import { PASSWORD_MIN_LENGTH, type InvitePreview } from '@moodynote/shared-types';
import { Button, TextField } from '@moodynote/ui';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiRequestError } from '../../lib/api-client';
import { errorMessage, fieldErrors } from '../../lib/error-message';
import { AppLoading } from '../../shell/app-loading';
import { AuthFrame, OrWithPassword, ProviderButton } from './auth-frame';
import { useSession } from './session-store';
import { useAcceptInvite, useAuthCapabilities, useInvitePreview, useSignOut } from './use-auth';

const goToStart = () => window.location.assign('/');

export const InviteScreen = ({ token }: { token: string }) => {
  const { t } = useTranslation();
  const capabilities = useAuthCapabilities();
  const preview = useInvitePreview(token);
  const user = useSession((state) => state.user);
  const signOut = useSignOut();

  const instanceName = capabilities.data?.instanceName ?? t('app.name');

  if (capabilities.isPending) return <AppLoading />;

  if (user !== null) {
    return (
      <AuthFrame
        instanceName={instanceName}
        intro={t('invite.signedInHint')}
        title={t('invite.signedInTitle', { name: user.displayName })}
      >
        <div className="flex items-center gap-3">
          <Button onClick={goToStart} type="button" variant="ghost">
            {t('invite.toBoards')}
          </Button>
          <Button
            className="flex-1"
            disabled={signOut.isPending}
            onClick={() => signOut.mutate()}
            type="button"
            variant="primary"
          >
            {t('auth.signOut')}
          </Button>
        </div>
      </AuthFrame>
    );
  }

  if (preview.isPending) return <AppLoading />;

  if (preview.isError) {
    const code = preview.error instanceof ApiRequestError ? preview.error.code : null;
    const [title, intro] =
      code === 'EMAIL_ALREADY_REGISTERED'
        ? [t('invite.registeredTitle'), undefined]
        : code === 'INVITE_EXPIRED'
          ? [t('invite.expiredTitle'), t('invite.askAgain')]
          : code === 'INVITE_NOT_FOUND'
            ? [t('invite.goneTitle'), t('invite.askAgain')]
            : [t('status.unreachable'), t('status.unreachableHint')];
    return (
      <AuthFrame instanceName={instanceName} intro={intro} title={title}>
        <Button onClick={goToStart} type="button" variant="primary">
          {t('auth.signIn')}
        </Button>
      </AuthFrame>
    );
  }

  return (
    <AcceptForm
      instanceName={instanceName}
      preview={preview.data}
      provider={capabilities.data?.oidcEnabled === true ? capabilities.data.oidcProviderName : null}
      token={token}
    />
  );
};

const AcceptForm = ({
  instanceName,
  preview,
  provider,
  token,
}: {
  instanceName: string;
  preview: InvitePreview;
  provider: string | null;
  token: string;
}) => {
  const { t } = useTranslation();
  const accept = useAcceptInvite(token);

  const [displayName, setDisplayName] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [password, setPassword] = useState('');
  const [withPassword, setWithPassword] = useState(false);

  const fields = fieldErrors(accept.error, t);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    accept.mutate({
      displayName,
      firstName: firstName.trim() === '' ? null : firstName.trim(),
      lastName: lastName.trim() === '' ? null : lastName.trim(),
      password,
    });
  };

  return (
    <AuthFrame
      instanceName={instanceName}
      intro={
        preview.invitedBy === null
          ? t('invite.introAnonymous')
          : t('invite.intro', { name: preview.invitedBy })
      }
      title={t('auth.signUpTitle')}
    >
      {provider !== null && (
        <>
          <ProviderButton href="/api/auth/oidc/start?next=%2F" provider={provider} />
          <p className="mt-3 px-1 text-sm text-foreground-muted">
            {t('invite.providerEmail', { email: preview.email })}
          </p>
          <OrWithPassword onOpen={() => setWithPassword(true)} open={withPassword} />
        </>
      )}

      {(provider === null || withPassword) && (
        <form className="flex flex-col gap-5" noValidate onSubmit={submit}>
          <TextField
            autoComplete="nickname"
            autoFocus
            error={fields.displayName}
            hint={t('firstRun.displayNameHint')}
            label={t('auth.displayName')}
            onChange={(event) => setDisplayName(event.target.value)}
            required
            value={displayName}
          />

          <div className="grid grid-cols-2 gap-4">
            <TextField
              autoComplete="given-name"
              error={fields.firstName}
              label={t('auth.firstName')}
              onChange={(event) => setFirstName(event.target.value)}
              value={firstName}
            />
            <TextField
              autoComplete="family-name"
              error={fields.lastName}
              label={t('auth.lastName')}
              onChange={(event) => setLastName(event.target.value)}
              value={lastName}
            />
          </div>

          <TextField
            autoComplete="email"
            disabled
            label={t('auth.email')}
            readOnly
            value={preview.email}
          />

          <TextField
            autoComplete="new-password"
            error={fields.password}
            hint={t('auth.passwordRule', { count: PASSWORD_MIN_LENGTH })}
            label={t('auth.password')}
            minLength={PASSWORD_MIN_LENGTH}
            onChange={(event) => setPassword(event.target.value)}
            required
            type="password"
            value={password}
          />

          {accept.isError && Object.keys(fields).length === 0 && (
            <p className="text-sm text-danger" role="alert">
              {errorMessage(accept.error, t)}
            </p>
          )}

          <Button
            className="mt-1 w-full"
            disabled={accept.isPending}
            type="submit"
            variant={provider === null ? 'primary' : 'secondary'}
          >
            {accept.isPending ? t('common.working') : t('auth.createAccount')}
          </Button>
        </form>
      )}
    </AuthFrame>
  );
};
