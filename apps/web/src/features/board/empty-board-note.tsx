import { DEFAULT_NOTE_COLOR, MOTION, paperBackground } from '@moodynote/ui';
import { useTranslation } from 'react-i18next';
import { NoteFold } from '../../shell/note-fold';

export const EmptyBoardNote = ({ readOnly }: { readOnly: boolean }) => {
  const { t } = useTranslation();

  return (
    <div
      className="pointer-events-none absolute inset-x-0 top-1/4 flex animate-toolbar-in justify-center px-6"
      style={{ animationDelay: `${String(MOTION.cardOut.duration)}ms` }}
    >
      <div
        className="relative w-64 rounded-card rounded-br-none p-4 shadow-resting"
        style={{ background: paperBackground(DEFAULT_NOTE_COLOR), transform: 'rotate(-2deg)' }}
      >
        <p className="font-display text-xl font-semibold leading-tight">
          {t(readOnly ? 'board.emptyTitleViewOnly' : 'board.emptyTitle')}
        </p>
        <p className="mt-2 text-body leading-relaxed">
          {t(readOnly ? 'board.emptyHintViewOnly' : 'board.emptyHint')}
        </p>
        <NoteFold />
      </div>
    </div>
  );
};
