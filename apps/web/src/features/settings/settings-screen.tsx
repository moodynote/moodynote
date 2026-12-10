import { PALETTE_NAMES, type PaletteName } from '@moodynote/shared-types';
import { Button, cn } from '@moodynote/ui';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../../lib/error-message';
import { Page, PageHeader, useSavedNotice } from '../../shell/page';
import { previewPalette, repaintPalette, shownPalette } from '../../shell/palette';
import { Setting, SettingGroup } from '../../shell/setting';
import { THEME_PREFERENCES, useTheme } from '../../shell/theme';
import { useSession } from '../auth/session-store';
import { useUpdateProfile } from '../auth/use-auth';
import { NotificationSettings } from '../notifications/notification-settings';

export const SettingsScreen = () => {
  const { t } = useTranslation();

  return (
    <Page>
      <PageHeader title={t('settings.title')} />

      <SettingGroup>
        <ThemeSetting />
        <PaletteSetting />
      </SettingGroup>

      <SettingGroup>
        <NotificationSettings />
      </SettingGroup>
    </Page>
  );
};

const ThemeSetting = () => {
  const { t } = useTranslation();
  const showSavedNotice = useSavedNotice();
  const preference = useTheme((state) => state.preference);
  const setPreference = useTheme((state) => state.setPreference);

  return (
    <Setting about={t('settings.themeAbout')} name={t('settings.theme')}>
      {(id) => (
        <div aria-labelledby={id} className="flex items-center gap-1" role="group">
          {THEME_PREFERENCES.map((option) => (
            <Button
              aria-pressed={preference === option}
              key={option}
              onClick={() => {
                if (option === preference) return;
                setPreference(option);
                showSavedNotice();
              }}
              selected={preference === option}
              size="sm"
              variant="tool"
            >
              {t(`theme.${option}`)}
            </Button>
          ))}
        </div>
      )}
    </Setting>
  );
};

const PaletteSetting = () => {
  const { t } = useTranslation();
  const showSavedNotice = useSavedNotice();
  const user = useSession((state) => state.user);
  const update = useUpdateProfile();
  const currentPalette = shownPalette();

  const choose = (palette: PaletteName) => {
    if (palette === user?.palette) return;
    previewPalette(palette);
    update.mutate({ palette }, { onError: repaintPalette, onSuccess: showSavedNotice });
  };

  return (
    <Setting about={t('settings.paletteAbout')} name={t('settings.palette')}>
      {(id) => (
        <div className="@container">
          <div
            aria-labelledby={id}
            className="grid grid-cols-3 gap-2.5 @[33rem]:grid-cols-6"
            role="radiogroup"
          >
            {PALETTE_NAMES.map((name) => (
              <button
                aria-checked={currentPalette === name}
                className={cn(
                  'rounded-group bg-surface p-1.5 text-left',
                  'shadow-[inset_0_0_0_1px_var(--color-border)] transition-shadow',
                  'hover:shadow-[inset_0_0_0_1px_var(--color-border-strong)]',
                  'focus-visible:outline-2 focus-visible:outline-offset-2',
                  'focus-visible:outline-accent',
                  currentPalette === name &&
                    cn(
                      'shadow-[inset_0_0_0_2px_var(--color-accent)]',
                      'hover:shadow-[inset_0_0_0_2px_var(--color-accent)]',
                    ),
                )}
                disabled={update.isPending}
                key={name}
                onClick={() => choose(name)}
                role="radio"
                type="button"
              >
                <span className="relative block h-14 rounded-item bg-canvas" data-palette={name}>
                  <span
                    className={cn(
                      'absolute inset-y-3 left-2.5 right-7 rounded-tile bg-surface',
                      'shadow-[0_0_0_1px_var(--color-border)]',
                    )}
                  />
                  <span
                    className={cn(
                      'absolute right-2.5 top-[1.35rem] size-3',
                      'rounded-full bg-accent',
                    )}
                  />
                </span>
                <span className="block px-1 pb-0.5 pt-1.5 text-xs">{t(`palette.${name}`)}</span>
              </button>
            ))}
          </div>

          {update.error !== null && (
            <p className="mt-2 text-sm text-danger" role="alert">
              {errorMessage(update.error, t)}
            </p>
          )}
        </div>
      )}
    </Setting>
  );
};
