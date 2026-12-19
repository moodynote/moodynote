import { DEFAULT_HISTORY_SETTINGS, type HistorySettings } from '@moodynote/shared-types';
import { useTranslation } from 'react-i18next';
import { SettingGroup } from '../../shell/setting';
import { NumberSetting } from './number-setting';

const RANGES: Record<keyof HistorySettings, { min: number; max: number }> = {
  restMinutes: { min: 1, max: 60 },
  busyMinutes: { min: 5, max: 240 },
  keepAllHours: { min: 1, max: 168 },
  keepDailyDays: { min: 0, max: 365 },
};

export const AdminHistorySettings = ({ history }: { history: HistorySettings }) => {
  const { t } = useTranslation();

  const renderRow = (key: keyof HistorySettings, name: string, unit: string) => (
    <NumberSetting
      defaultValue={DEFAULT_HISTORY_SETTINGS[key]}
      errorField={`history.${key}`}
      max={RANGES[key].max}
      min={RANGES[key].min}
      name={name}
      patch={(value) => ({ history: { ...history, [key]: value } })}
      saved={history[key]}
      unit={unit}
    />
  );

  return (
    <>
      <SettingGroup>
        {renderRow('restMinutes', t('adminHistory.rest'), t('adminHistory.minutes'))}
        {renderRow('busyMinutes', t('adminHistory.busy'), t('adminHistory.minutes'))}
      </SettingGroup>
      <SettingGroup>
        {renderRow('keepAllHours', t('adminHistory.keepAll'), t('adminHistory.hours'))}
        {renderRow('keepDailyDays', t('adminHistory.keepDaily'), t('admin.days'))}
      </SettingGroup>
    </>
  );
};
