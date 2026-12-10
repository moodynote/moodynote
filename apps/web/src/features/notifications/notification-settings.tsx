import { EMAIL_MODES, type NotificationPreference } from '@moodynote/shared-types';
import { Select } from '@moodynote/ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../../lib/error-message';
import { InlineLoading } from '../../shell/app-loading';
import { useSavedNotice } from '../../shell/page';
import { QueryError } from '../../shell/query-error';
import { Setting } from '../../shell/setting';
import { useNotificationPreferences, useSaveNotificationPreferences } from './use-notifications';

export const NotificationSettings = () => {
  const { t } = useTranslation();
  const showSavedNotice = useSavedNotice();
  const preferencesQuery = useNotificationPreferences();
  const save = useSaveNotificationPreferences();
  const [optimisticPreferences, setOptimisticPreferences] = useState<
    NotificationPreference[] | null
  >(null);
  const [serverPreferences, setServerPreferences] = useState(preferencesQuery.data);
  if (serverPreferences !== preferencesQuery.data) {
    setServerPreferences(preferencesQuery.data);
    setOptimisticPreferences(null);
  }

  if (preferencesQuery.isPending) return <InlineLoading />;
  if (preferencesQuery.isError) {
    return (
      <QueryError error={preferencesQuery.error} onRetry={() => void preferencesQuery.refetch()} />
    );
  }

  const { emailAvailable } = preferencesQuery.data;
  const preferences = optimisticPreferences ?? preferencesQuery.data.items;
  const changePreference = (
    kind: NotificationPreference['kind'],
    patch: Partial<NotificationPreference>,
  ) => {
    const nextPreferences = preferences.map((preference) =>
      preference.kind === kind ? { ...preference, ...patch } : preference,
    );
    setOptimisticPreferences(nextPreferences);
    save.mutate(nextPreferences, { onSuccess: showSavedNotice });
  };

  return (
    <>
      {!emailAvailable && (
        <p className="py-2.5 text-sm text-foreground-muted sm:ml-[12.5rem]">
          {t('notificationSettings.noEmail')}
        </p>
      )}

      {preferences.map((preference) => (
        <Setting
          labelsField
          key={preference.kind}
          name={t('notificationSettings.emailOf', {
            name: t(`notificationSettings.kind.${preference.kind}`),
          })}
        >
          {(id) => (
            <div className="sm:max-w-[13rem]">
              <Select
                disabled={!emailAvailable}
                id={id}
                onChange={(event) =>
                  changePreference(preference.kind, {
                    email: event.target.value as NotificationPreference['email'],
                  })
                }
                value={emailAvailable ? preference.email : 'off'}
              >
                {EMAIL_MODES.map((mode) => (
                  <option key={mode} value={mode}>
                    {t(`notificationSettings.mode.${mode}`)}
                  </option>
                ))}
              </Select>
            </div>
          )}
        </Setting>
      ))}

      {save.isError && (
        <p className="mt-2 text-sm text-danger" role="alert">
          {errorMessage(save.error, t)}
        </p>
      )}
    </>
  );
};
