import {
  HAND_COLORS,
  PASSWORD_MIN_LENGTH,
  type CurrentUser,
  type HandColorName,
} from '@moodynote/shared-types';
import { Button, TextField, cn, inkColor } from '@moodynote/ui';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage, fieldErrors } from '../../lib/error-message';
import { useRequiredFields } from '../../lib/use-required-fields';
import { Avatar } from '../../shell/avatar';
import { Page, PageHeader, useSavedNotice } from '../../shell/page';
import {
  RowFailure,
  RowSave,
  Setting,
  SettingGroup,
  prepareFocusReturn,
} from '../../shell/setting';
import { useSession } from '../auth/session-store';
import {
  useChangePassword,
  useRemoveAvatar,
  useUpdateProfile,
  useUploadAvatar,
} from '../auth/use-auth';

export const ProfileScreen = () => {
  const { t } = useTranslation();
  const user = useSession((state) => state.user);

  return (
    <Page>
      <PageHeader title={t('account.profile')} />

      {user !== null && (
        <>
          <SettingGroup>
            <PictureSetting user={user} />
            <ColorSetting user={user} />
          </SettingGroup>

          <SettingGroup key={user.id}>
            <DisplayNameSetting user={user} />
            <FullNameSetting user={user} />
            <EmailSetting user={user} />
          </SettingGroup>

          {user.hasPassword !== false && (
            <SettingGroup>
              <PasswordSetting />
            </SettingGroup>
          )}
        </>
      )}
    </Page>
  );
};

const PictureSetting = ({ user }: { user: CurrentUser }) => {
  const { t } = useTranslation();
  const showSavedNotice = useSavedNotice();
  const upload = useUploadAvatar();
  const remove = useRemoveAvatar();
  const picker = useRef<HTMLInputElement>(null);

  const isPending = upload.isPending || remove.isPending;
  const failure = upload.error ?? remove.error;

  const uploadChosenFile = async (file: File | undefined) => {
    if (file === undefined) return;
    upload.mutate(new Uint8Array(await file.arrayBuffer()), { onSuccess: showSavedNotice });
  };

  return (
    <Setting about={t('account.avatarAbout')} name={t('account.avatar')}>
      {(id) => (
        <>
          <div aria-labelledby={id} className="flex items-center gap-3" role="group">
            <Avatar className="size-12 text-xl" name={user.displayName} url={user.avatarUrl} />

            <input
              accept="image/*"
              className="hidden"
              onChange={(event) => {
                void uploadChosenFile(event.target.files?.[0]);
                // The browser fires no change event for the same file unless the value is cleared.
                event.target.value = '';
              }}
              ref={picker}
              type="file"
            />

            <Button
              className="max-sm:h-10 max-sm:px-4"
              disabled={isPending}
              onClick={() => picker.current?.click()}
              size="sm"
              variant="secondary"
            >
              {isPending ? t('common.working') : t('account.uploadAvatar')}
            </Button>

            {user.avatarUrl !== null && (
              <Button
                className="max-sm:h-10"
                disabled={isPending}
                onClick={() => remove.mutate(undefined, { onSuccess: showSavedNotice })}
                size="sm"
                variant="ghost"
              >
                {t('common.remove')}
              </Button>
            )}
          </div>

          {failure !== null && (
            <p className="mt-2 text-sm text-danger" role="alert">
              {errorMessage(failure, t)}
            </p>
          )}
        </>
      )}
    </Setting>
  );
};

const ColorSetting = ({ user }: { user: CurrentUser }) => {
  const { t } = useTranslation();
  const showSavedNotice = useSavedNotice();
  const update = useUpdateProfile();

  const choose = (handColor: HandColorName) => {
    if (handColor !== user.handColor) update.mutate({ handColor }, { onSuccess: showSavedNotice });
  };

  return (
    <Setting about={t('account.handColorAbout')} name={t('account.handColor')}>
      {(id) => (
        <>
          <div
            aria-labelledby={id}
            className="flex flex-wrap items-center gap-2 max-sm:justify-between max-sm:gap-x-0.5"
            role="radiogroup"
          >
            {HAND_COLORS.map((color) => (
              <button
                aria-checked={user.handColor === color.name}
                aria-label={t(`color.${color.name}`)}
                className={cn(
                  'size-6 rounded-full transition-transform hover:scale-110 sm:size-7',
                  user.handColor === color.name && 'outline-2 outline-offset-2 outline-foreground',
                )}
                disabled={update.isPending}
                key={color.name}
                onClick={() => choose(color.name)}
                role="radio"
                style={{ background: inkColor(color.hex) }}
                type="button"
              />
            ))}
          </div>

          {update.error !== null && (
            <p className="mt-2 text-sm text-danger" role="alert">
              {errorMessage(update.error, t)}
            </p>
          )}
        </>
      )}
    </Setting>
  );
};

const DisplayNameSetting = ({ user }: { user: CurrentUser }) => {
  const { t } = useTranslation();
  const showSavedNotice = useSavedNotice();
  const update = useUpdateProfile();
  const requiredFields = useRequiredFields();
  const [displayName, setDisplayName] = useState(user.displayName);

  const trimmedName = displayName.trim();
  const missingNameError = requiredFields.requiredError(trimmedName === '');
  const profileFieldErrors = fieldErrors(update.error, t);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (requiredFields.blocksSubmit(trimmedName === '') || trimmedName === user.displayName) return;
    const returnFocus = prepareFocusReturn(requiredFields.formRef.current);
    update.mutate(
      { displayName: trimmedName },
      {
        onSuccess: (saved) => {
          returnFocus();
          setDisplayName(saved.displayName);
          showSavedNotice();
        },
      },
    );
  };

  const revertOnEscape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || displayName === user.displayName) return;
    event.preventDefault();
    setDisplayName(user.displayName);
    update.reset();
  };

  return (
    <Setting labelsField name={t('auth.displayName')}>
      {(id) => (
        <>
          <form
            className="flex items-start gap-2"
            noValidate
            onKeyDown={revertOnEscape}
            onSubmit={submit}
            ref={requiredFields.formRef}
          >
            <div className="min-w-0 flex-1 sm:max-w-[22.5rem]">
              <TextField
                autoComplete="nickname"
                error={missingNameError ?? profileFieldErrors.displayName}
                id={id}
                onChange={(event) => setDisplayName(event.target.value)}
                required
                value={displayName}
              />
            </div>
            <RowSave changed={trimmedName !== user.displayName} pending={update.isPending} />
          </form>
          <RowFailure error={update.error} fields={profileFieldErrors} />
        </>
      )}
    </Setting>
  );
};

const nullIfBlank = (typed: string): string | null => (typed.trim() === '' ? null : typed.trim());

const FullNameSetting = ({ user }: { user: CurrentUser }) => {
  const { t } = useTranslation();
  const showSavedNotice = useSavedNotice();
  const update = useUpdateProfile();
  const form = useRef<HTMLFormElement>(null);
  const [firstName, setFirstName] = useState(user.firstName ?? '');
  const [lastName, setLastName] = useState(user.lastName ?? '');

  const hasChanges =
    nullIfBlank(firstName) !== user.firstName || nullIfBlank(lastName) !== user.lastName;
  const profileFieldErrors = fieldErrors(update.error, t);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!hasChanges) return;
    const returnFocus = prepareFocusReturn(form.current);
    update.mutate(
      { firstName: nullIfBlank(firstName), lastName: nullIfBlank(lastName) },
      {
        onSuccess: (saved) => {
          returnFocus();
          setFirstName(saved.firstName ?? '');
          setLastName(saved.lastName ?? '');
          showSavedNotice();
        },
      },
    );
  };

  const revertOnEscape = (event: KeyboardEvent) => {
    const hasUnsavedText =
      firstName !== (user.firstName ?? '') || lastName !== (user.lastName ?? '');
    if (event.key !== 'Escape' || !hasUnsavedText) return;
    event.preventDefault();
    setFirstName(user.firstName ?? '');
    setLastName(user.lastName ?? '');
    update.reset();
  };

  return (
    <Setting name={t('account.fullName')}>
      {(id) => (
        <>
          <form
            className="flex items-start gap-2"
            noValidate
            onKeyDown={revertOnEscape}
            onSubmit={submit}
            ref={form}
          >
            <div
              aria-labelledby={id}
              className="flex min-w-0 flex-1 gap-2 sm:max-w-[22.5rem]"
              role="group"
            >
              <div className="min-w-0 flex-1">
                <TextField
                  autoComplete="given-name"
                  error={profileFieldErrors.firstName}
                  hideLabel
                  label={t('auth.firstName')}
                  onChange={(event) => setFirstName(event.target.value)}
                  value={firstName}
                />
              </div>
              <div className="min-w-0 flex-1">
                <TextField
                  autoComplete="family-name"
                  error={profileFieldErrors.lastName}
                  hideLabel
                  label={t('auth.lastName')}
                  onChange={(event) => setLastName(event.target.value)}
                  value={lastName}
                />
              </div>
            </div>
            <RowSave changed={hasChanges} pending={update.isPending} />
          </form>
          <RowFailure error={update.error} fields={profileFieldErrors} />
        </>
      )}
    </Setting>
  );
};

const EmailSetting = ({ user }: { user: CurrentUser }) => {
  const { t } = useTranslation();

  return (
    <Setting name={t('auth.email')}>
      {() => (
        <p
          className={cn(
            'flex flex-col gap-0.5',
            'sm:flex-row sm:flex-wrap sm:items-baseline sm:gap-x-2.5',
          )}
        >
          <span className="min-w-0 text-body [overflow-wrap:anywhere]">{user.email}</span>
          <span className="text-[0.8125rem] text-foreground-muted">{t('account.emailHint')}</span>
        </p>
      )}
    </Setting>
  );
};

const PasswordSetting = () => {
  const { t } = useTranslation();
  const showSavedNotice = useSavedNotice();
  const changePassword = useChangePassword();
  const [isOpen, setIsOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const openButton = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (!isOpen && wasOpen.current) openButton.current?.focus();
    wasOpen.current = isOpen;
  }, [isOpen]);

  const passwordFieldErrors = fieldErrors(changePassword.error, t);

  const close = () => {
    setIsOpen(false);
    setCurrentPassword('');
    setNewPassword('');
    changePassword.reset();
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    changePassword.mutate(
      { currentPassword, newPassword },
      {
        onSuccess: () => {
          close();
          showSavedNotice();
        },
      },
    );
  };

  if (!isOpen) {
    return (
      <Setting about={t('account.passwordAbout')} name={t('account.password')}>
        {() => (
          <div>
            <Button
              className="max-sm:h-10 max-sm:px-4"
              onClick={() => setIsOpen(true)}
              ref={openButton}
              size="sm"
              variant="secondary"
            >
              {t('account.changePassword')}
            </Button>
          </div>
        )}
      </Setting>
    );
  }

  return (
    <form
      noValidate
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        close();
      }}
      onSubmit={submit}
    >
      <Setting labelsField name={t('account.currentPassword')}>
        {(id) => (
          <div className="sm:max-w-[22.5rem]">
            <TextField
              autoComplete="current-password"
              autoFocus
              error={passwordFieldErrors.currentPassword}
              id={id}
              onChange={(event) => setCurrentPassword(event.target.value)}
              required
              type="password"
              value={currentPassword}
            />
          </div>
        )}
      </Setting>

      <Setting about={t('account.passwordAbout')} labelsField name={t('account.newPassword')}>
        {(id) => (
          <div className="flex flex-col gap-4 sm:max-w-[22.5rem]">
            <TextField
              autoComplete="new-password"
              error={passwordFieldErrors.newPassword}
              hint={t('auth.passwordRule', { count: PASSWORD_MIN_LENGTH })}
              id={id}
              minLength={PASSWORD_MIN_LENGTH}
              onChange={(event) => setNewPassword(event.target.value)}
              required
              type="password"
              value={newPassword}
            />

            {changePassword.isError && Object.keys(passwordFieldErrors).length === 0 && (
              <p className="text-sm text-danger" role="alert">
                {errorMessage(changePassword.error, t)}
              </p>
            )}

            <div className="flex items-center gap-2">
              <Button disabled={changePassword.isPending} type="submit" variant="primary">
                {t('account.changePassword')}
              </Button>
              <Button onClick={close} type="button" variant="ghost">
                {t('common.cancel')}
              </Button>
            </div>
          </div>
        )}
      </Setting>
    </form>
  );
};
