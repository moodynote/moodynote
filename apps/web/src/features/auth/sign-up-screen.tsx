import { PASSWORD_MIN_LENGTH } from '@moodynote/shared-types';
import { Button, TextField } from '@moodynote/ui';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage, fieldErrors } from '../../lib/error-message';
import { AuthFrame } from './auth-frame';
import { useRegister } from './use-auth';

export const SignUpScreen = ({
  instanceName,
  onBack,
}: {
  instanceName: string;
  onBack: () => void;
}) => {
  const { t } = useTranslation();
  const register = useRegister();

  const [displayName, setDisplayName] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const fields = fieldErrors(register.error, t);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    register.mutate({
      displayName,
      firstName: firstName.trim() === '' ? null : firstName.trim(),
      lastName: lastName.trim() === '' ? null : lastName.trim(),
      email,
      password,
    });
  };

  return (
    <AuthFrame
      instanceName={instanceName}
      intro={t('auth.signUpHint')}
      title={t('auth.signUpTitle')}
    >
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
          error={fields.email}
          inputMode="email"
          label={t('auth.email')}
          onChange={(event) => setEmail(event.target.value)}
          required
          type="email"
          value={email}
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

        {register.isError && Object.keys(fields).length === 0 && (
          <p className="text-sm text-danger" role="alert">
            {errorMessage(register.error, t)}
          </p>
        )}

        <div className="mt-1 flex items-center gap-3">
          <Button onClick={onBack} type="button" variant="ghost">
            {t('common.back')}
          </Button>
          <Button className="flex-1" disabled={register.isPending} type="submit" variant="primary">
            {register.isPending ? t('common.working') : t('auth.createAccount')}
          </Button>
        </div>
      </form>
    </AuthFrame>
  );
};
