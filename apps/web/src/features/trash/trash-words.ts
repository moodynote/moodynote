import type { TrashedBoard } from '@moodynote/shared-types';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { listWords } from '../../shell/list-words';
import { useSession } from '../auth/session-store';

const DAY_MS = 24 * 60 * 60_000;

const SOON_DAYS = 7;

export const daysLeft = (goesAt: string, now: Date): number =>
  Math.max(0, Math.ceil((new Date(goesAt).getTime() - now.getTime()) / DAY_MS));

export type Trashed = Pick<TrashedBoard, 'deletedBy' | 'deletedAt' | 'goesAt'>;

export const trashWords = ({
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
  const words = listWords({ t, language, selfId, now });

  return {
    deleted: (thing: Trashed): string => words.by(thing.deletedBy, thing.deletedAt),
    goes: (thing: Trashed): { text: string; isSoon: boolean } => {
      const remainingDays = daysLeft(thing.goesAt, now);
      return {
        text:
          remainingDays === 0 ? t('trash.goesNow') : t('trash.goesIn', { count: remainingDays }),
        isSoon: remainingDays <= SOON_DAYS,
      };
    },
  };
};

export const useTrashWords = () => {
  const { t, i18n } = useTranslation();
  const selfId = useSession((state) => state.user?.id);
  return trashWords({ t, language: i18n.language, selfId, now: new Date() });
};
