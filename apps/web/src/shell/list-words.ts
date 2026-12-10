import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { useSession } from '../features/auth/session-store';
import { dayNamed } from '../lib/days';

type Actor = { id: string; name: string } | null;

export const listWords = ({
  t,
  language,
  selfId,
  now,
}: {
  t: TFunction;
  language: string;
  selfId: string | undefined;
  now: Date;
}) => {
  const formatDay = (moment: Date, isCapitalized = true): string => {
    const namedDay = dayNamed(moment, now);
    if (namedDay === 'today') return isCapitalized ? t('common.today') : t('list.today');
    if (namedDay === 'yesterday') {
      return isCapitalized ? t('common.yesterday') : t('list.yesterday');
    }
    return new Intl.DateTimeFormat(language, {
      month: 'short',
      day: 'numeric',
      ...(namedDay.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
    }).format(namedDay);
  };

  return {
    day: formatDay,
    by: (actor: Actor, timestamp: string): string => {
      const moment = new Date(timestamp);
      if (actor === null) return formatDay(moment);
      const name = actor.id === selfId ? t('list.you') : actor.name;
      return t('list.by', { name, day: formatDay(moment, false) });
    },
    at: (moment: Date, isCapitalized = true): string =>
      t('list.dayAndTime', {
        day: formatDay(moment, isCapitalized),
        time: new Intl.DateTimeFormat(language, { timeStyle: 'short' }).format(moment),
      }),
  };
};

export const useListWords = () => {
  const { t, i18n } = useTranslation();
  const selfId = useSession((state) => state.user?.id);
  return listWords({ t, language: i18n.language, selfId, now: new Date() });
};
