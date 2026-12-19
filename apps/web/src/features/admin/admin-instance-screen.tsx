import {
  DEFAULT_AUDIT_RETENTION_DAYS,
  DEFAULT_RETENTION_GRACE_PERIOD_DAYS,
  DEFAULT_UPLOAD_LIMITS,
  MAX_IMAGE_BYTES,
  type InstanceSettings,
} from '@moodynote/shared-types';
import { Checkbox, TextField } from '@moodynote/ui';
import { useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage, fieldErrors } from '../../lib/error-message';
import { useRequiredFields } from '../../lib/use-required-fields';
import { InlineLoading } from '../../shell/app-loading';
import { Page, PageHeader, useSavedNotice } from '../../shell/page';
import { QueryError } from '../../shell/query-error';
import {
  prepareFocusReturn,
  RowFailure,
  RowSave,
  Setting,
  SettingGroup,
} from '../../shell/setting';
import { AdminEmailSettings } from './admin-email-settings';
import { AdminHistorySettings } from './admin-history-settings';
import { AdminOidcSettings } from './admin-oidc-settings';
import { NumberSetting } from './number-setting';
import { useInstanceSettings, useUpdateInstanceSettings } from './use-admin';

const MEGABYTE = 1024 * 1024;

const WithSettings = ({ children }: { children: (settings: InstanceSettings) => ReactNode }) => {
  const settings = useInstanceSettings();
  if (settings.isPending) return <InlineLoading />;
  if (settings.isError) {
    return <QueryError error={settings.error} onRetry={() => void settings.refetch()} />;
  }
  return children(settings.data);
};

export const AdminGeneralScreen = () => {
  const { t } = useTranslation();

  return (
    <Page>
      <PageHeader title={t('settingsNav.general')} />
      <WithSettings>
        {(settings) => (
          <SettingGroup>
            <InstanceNameSetting saved={settings.instanceName} />
            <NumberSetting
              defaultValue={DEFAULT_UPLOAD_LIMITS.imageBytes / MEGABYTE}
              errorField="uploadLimits.imageBytes"
              max={MAX_IMAGE_BYTES / MEGABYTE}
              min={1}
              name={t('admin.imageLimit')}
              patch={(megabytes) => ({
                uploadLimits: { ...settings.uploadLimits, imageBytes: megabytes * MEGABYTE },
              })}
              saved={Math.round(settings.uploadLimits.imageBytes / MEGABYTE)}
              unit={t('admin.megabytes')}
            />
          </SettingGroup>
        )}
      </WithSettings>
    </Page>
  );
};

const InstanceNameSetting = ({ saved }: { saved: string }) => {
  const { t } = useTranslation();
  const showSavedNotice = useSavedNotice();
  const update = useUpdateInstanceSettings();
  const requiredFields = useRequiredFields();
  const [name, setName] = useState(saved);

  const trimmedName = name.trim();
  const missingNameError = requiredFields.requiredError(trimmedName === '');
  const settingsFieldErrors = fieldErrors(update.error, t);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (requiredFields.blocksSubmit(trimmedName === '') || trimmedName === saved) return;
    const returnFocus = prepareFocusReturn(requiredFields.formRef.current);
    update.mutate(
      { instanceName: trimmedName },
      {
        onSuccess: (settings) => {
          returnFocus();
          setName(settings.instanceName);
          showSavedNotice();
        },
      },
    );
  };

  const revertOnEscape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || name === saved) return;
    event.preventDefault();
    setName(saved);
    update.reset();
  };

  return (
    <Setting about={t('admin.instanceNameHint')} labelsField name={t('firstRun.instanceName')}>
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
                error={missingNameError ?? settingsFieldErrors.instanceName}
                id={id}
                onChange={(event) => setName(event.target.value)}
                required
                value={name}
              />
            </div>
            <RowSave changed={trimmedName !== saved} pending={update.isPending} />
          </form>
          <RowFailure error={update.error} fields={settingsFieldErrors} />
        </>
      )}
    </Setting>
  );
};

export const AdminSignInScreen = () => {
  const { t } = useTranslation();

  return (
    <Page>
      <PageHeader title={t('admin.signIn')} />
      <WithSettings>
        {(settings) => (
          <SettingGroup>
            <RegistrationSetting settings={settings} />
          </SettingGroup>
        )}
      </WithSettings>
      <SettingGroup>
        <AdminOidcSettings />
      </SettingGroup>
    </Page>
  );
};

const RegistrationSetting = ({ settings }: { settings: InstanceSettings }) => {
  const { t } = useTranslation();
  const showSavedNotice = useSavedNotice();
  const update = useUpdateInstanceSettings();
  const isRegistrationOpen = update.isPending
    ? (update.variables.registrationEnabled ?? settings.registrationEnabled)
    : settings.registrationEnabled;

  return (
    <Setting about={t('admin.registrationAbout')} name={t('admin.registrationTitle')}>
      {() => (
        <div>
          <Checkbox
            checked={isRegistrationOpen}
            disabled={update.isPending}
            label={t('admin.registration')}
            onChange={(event) =>
              update.mutate(
                { registrationEnabled: event.target.checked },
                { onSuccess: showSavedNotice },
              )
            }
          />
          {update.isError && (
            <p className="mt-2 text-sm text-danger" role="alert">
              {errorMessage(update.error, t)}
            </p>
          )}
        </div>
      )}
    </Setting>
  );
};

export const AdminEmailScreen = () => {
  const { t } = useTranslation();

  return (
    <Page>
      <PageHeader about={t('adminEmail.about')} title={t('adminEmail.title')} />
      <SettingGroup>
        <AdminEmailSettings />
      </SettingGroup>
    </Page>
  );
};

export const AdminHistoryScreen = () => {
  const { t } = useTranslation();

  return (
    <Page>
      <PageHeader about={t('adminHistory.about')} title={t('adminHistory.title')} />
      <WithSettings>
        {(settings) => <AdminHistorySettings history={settings.history} />}
      </WithSettings>
    </Page>
  );
};

const RETENTION_ROWS = {
  retentionGracePeriodDays: { min: 1, max: 365, defaultValue: DEFAULT_RETENTION_GRACE_PERIOD_DAYS },
  auditRetentionDays: { min: 30, max: 365, defaultValue: DEFAULT_AUDIT_RETENTION_DAYS },
} as const;

export const RetentionSetting = ({
  setting,
  about,
}: {
  setting: 'retentionGracePeriodDays' | 'auditRetentionDays';
  about: string;
}) => {
  const { t } = useTranslation();
  const settings = useInstanceSettings();

  if (settings.isError) {
    return <QueryError error={settings.error} onRetry={() => void settings.refetch()} />;
  }
  if (settings.isPending) return null;

  return (
    <SettingGroup>
      <NumberSetting
        about={about}
        defaultValue={RETENTION_ROWS[setting].defaultValue}
        errorField={setting}
        max={RETENTION_ROWS[setting].max}
        min={RETENTION_ROWS[setting].min}
        name={t('admin.keptFor')}
        patch={(days) =>
          setting === 'auditRetentionDays'
            ? { auditRetentionDays: days }
            : { retentionGracePeriodDays: days }
        }
        saved={settings.data[setting]}
        unit={t('admin.days')}
      />
    </SettingGroup>
  );
};
