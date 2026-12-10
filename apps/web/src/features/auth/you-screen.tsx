import { HAND_COLORS, type HandColorName } from '@moodynote/shared-types';
import { Button, TextField, cn, inkColor } from '@moodynote/ui';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage, fieldErrors } from '../../lib/error-message';
import { AppLoading } from '../../shell/app-loading';
import { useInstanceSettings } from '../admin/use-admin';
import { RemoteCursor } from '../board/canvas/remote-cursor';
import { PracticeWall } from '../practice/practice-wall';
import { AuthFrame, StepMarker } from './auth-frame';
import { FIRST_RUN_STEPS } from './first-run-screen';
import { useSession } from './session-store';
import { useAuthCapabilities, useMarkPracticed, useWelcome } from './use-auth';

const YOU_STEP_NUMBER = 6;

export const WelcomeGate = ({ isAdmin, children }: { isAdmin: boolean; children: ReactNode }) => {
  const user = useSession((state) => state.user);
  const needsWelcome = user !== null && !user.welcomed;
  const settings = useInstanceSettings({ enabled: isAdmin && needsWelcome });

  if (user !== null && user.welcomed && !user.practiced) return <FirstPractice />;
  if (!needsWelcome) return children;
  if (isAdmin && settings.isPending) return <AppLoading />;
  const step = settings.data?.setupStep;
  if (isAdmin && step === 'workspace') return children;
  return <YouScreen isFirstRun={isAdmin && step === 'you'} />;
};

const FirstPractice = () => {
  const { t } = useTranslation();
  const markPracticed = useMarkPracticed();

  return (
    <PracticeWall
      busy={markPracticed.isPending}
      failure={markPracticed.error == null ? null : errorMessage(markPracticed.error, t)}
      onDone={() => markPracticed.mutate()}
    />
  );
};

const YouScreen = ({ isFirstRun }: { isFirstRun: boolean }) => {
  const { t } = useTranslation();
  const user = useSession((state) => state.user);
  const capabilities = useAuthCapabilities();
  const welcome = useWelcome();
  const [name, setName] = useState(user?.displayName ?? '');
  const [color, setColor] = useState<HandColorName>(user?.handColor ?? HAND_COLORS[0].name);
  const colorLabelId = useId();

  if (user === null) return null;

  const fields = fieldErrors(welcome.error, t);
  const failure =
    welcome.error != null && Object.keys(fields).length === 0
      ? errorMessage(welcome.error, t)
      : null;
  const colorHex = HAND_COLORS.find((entry) => entry.name === color)?.hex ?? HAND_COLORS[0].hex;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    welcome.mutate({ displayName: name.trim(), handColor: color });
  };

  return (
    <AuthFrame
      instanceName={capabilities.data?.instanceName ?? t('app.name')}
      title={t('you.title')}
      {...(isFirstRun
        ? {
            cardCount: YOU_STEP_NUMBER,
            step: <StepMarker current={YOU_STEP_NUMBER} total={FIRST_RUN_STEPS} />,
          }
        : {})}
    >
      <form className="flex flex-col gap-6" noValidate onSubmit={submit}>
        <TextField
          autoFocus
          error={fields.displayName}
          label={t('auth.displayName')}
          onChange={(event) => setName(event.target.value)}
          required
          value={name}
        />

        <div
          // Not a fieldset: WebKit lays one out too tall until the next layout, moving Continue.
          aria-labelledby={colorLabelId}
          role="radiogroup"
        >
          <p className="mb-2 px-1 text-sm text-foreground-muted" id={colorLabelId}>
            {t('account.handColor')}
          </p>
          <div className="grid grid-cols-[repeat(6,2.75rem)] justify-between gap-y-3.5 px-0.5 py-1">
            {HAND_COLORS.map((entry) => (
              <label
                className={cn(
                  'relative size-11 cursor-pointer rounded-full',
                  'has-focus-visible:outline-2 has-focus-visible:outline-offset-3 has-focus-visible:outline-accent',
                  entry.name === color && 'outline-2 outline-offset-3 outline-foreground',
                )}
                key={entry.name}
                style={{ background: inkColor(entry.hex) }}
              >
                <input
                  aria-label={t(`color.${entry.name}`)}
                  checked={entry.name === color}
                  className="absolute inset-0 cursor-pointer appearance-none rounded-full opacity-0"
                  name="hand"
                  onChange={() => setColor(entry.name)}
                  type="radio"
                />
              </label>
            ))}
          </div>
        </div>

        <div aria-hidden className="relative h-14">
          <div className="absolute left-1/2 top-1 -translate-x-8">
            <RemoteCursor
              at={{ x: 0, y: 0 }}
              hand={{
                id: user.id,
                name: name.trim() === '' ? user.displayName : name.trim(),
                color: colorHex,
                role: null,
                joinedAt: null,
              }}
              scale={1}
            />
          </div>
        </div>

        {failure !== null && (
          <p className="text-sm text-danger" role="alert">
            {failure}
          </p>
        )}

        <Button className="w-full" disabled={welcome.isPending} type="submit" variant="primary">
          {t('common.continue')}
        </Button>
      </form>
    </AuthFrame>
  );
};
