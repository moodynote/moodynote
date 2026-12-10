import { PASSWORD_MIN_LENGTH } from '@moodynote/shared-types';
import { Button, TextField } from '@moodynote/ui';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage, fieldErrors } from '../../lib/error-message';
import { AuthFrame, StepMarker } from './auth-frame';
import { useBootstrap } from './use-auth';

export const FIRST_RUN_STEPS = 6;

export const FirstRunScreen = () => {
  const { t } = useTranslation();
  const bootstrap = useBootstrap();

  const [step, setStep] = useState<'instance' | 'account'>('instance');
  const [instanceName, setInstanceName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const fields = fieldErrors(bootstrap.error, t);

  const submitAccount = (event: FormEvent) => {
    event.preventDefault();
    bootstrap.mutate({
      instanceName,
      displayName,
      firstName: firstName.trim() === '' ? null : firstName.trim(),
      lastName: lastName.trim() === '' ? null : lastName.trim(),
      email,
      password,
    });
  };

  if (step === 'instance') {
    return (
      <AuthFrame
        cardCount={1}
        instanceName={t('app.name')}
        step={<StepMarker current={1} total={FIRST_RUN_STEPS} />}
        title={t('firstRun.instanceTitle')}
        wide
      >
        <form
          className="flex flex-col gap-5"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            setStep('account');
          }}
        >
          <TextField
            autoFocus
            hint={t('firstRun.instanceNameHint')}
            label={t('firstRun.instanceName')}
            onChange={(event) => setInstanceName(event.target.value)}
            required
            value={instanceName}
          />
          <Button className="mt-1 w-full" type="submit" variant="primary">
            {t('common.continue')}
          </Button>
        </form>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame
      cardCount={2}
      instanceName={instanceName}
      step={<StepMarker current={2} total={FIRST_RUN_STEPS} />}
      title={t('firstRun.accountTitle')}
      wide
    >
      <form className="flex flex-col gap-5" noValidate onSubmit={submitAccount}>
        <TextField
          autoComplete="nickname"
          autoFocus
          error={fields.displayName}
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

        {bootstrap.isError && Object.keys(fields).length === 0 && (
          <p className="text-sm text-danger" role="alert">
            {errorMessage(bootstrap.error, t)}
          </p>
        )}

        <div className="mt-1 flex items-center gap-3">
          <Button onClick={() => setStep('instance')} type="button" variant="ghost">
            {t('common.back')}
          </Button>
          <Button className="flex-1" disabled={bootstrap.isPending} type="submit" variant="primary">
            {bootstrap.isPending ? t('common.working') : t('firstRun.createAdmin')}
          </Button>
        </div>
      </form>
    </AuthFrame>
  );
};
