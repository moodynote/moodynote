import { MenuItem } from '@moodynote/ui';
import { useTranslation } from 'react-i18next';
import { RowAction, RowCell, RowActionOnHover, RowLine, RowMenu } from '../../shell/list';
import { useTrashWords, type Trashed } from './trash-words';

export const TrashCells = ({
  thing,
  name,
  busy,
  onRestore,
  onPurge,
}: {
  thing: Trashed;
  name: string;
  busy: boolean;
  onRestore: () => void;
  onPurge: (() => void) | undefined;
}) => {
  const { t } = useTranslation();
  const words = useTrashWords();
  const timeLeft = words.goes(thing);

  return (
    <>
      <RowCell className="hidden text-foreground-muted sm:block" column={t('trash.deleted')}>
        {words.deleted(thing)}
      </RowCell>

      <RowActionOnHover
        action={
          <RowAction disabled={busy} onClick={onRestore}>
            {t('trash.restore')}
          </RowAction>
        }
        className="hidden sm:block"
      >
        <RowCell
          className={timeLeft.isSoon ? 'text-danger' : 'text-foreground-muted'}
          column={t('trash.goes')}
        >
          {timeLeft.text}
        </RowCell>
      </RowActionOnHover>

      <RowMenu label={t('list.actions', { name })}>
        <MenuItem onSelect={onRestore}>{t('trash.restore')}</MenuItem>
        {onPurge !== undefined && (
          // Deferred so the dialog opens after the closing menu has taken the focus back.
          <MenuItem danger onSelect={() => window.setTimeout(onPurge)}>
            {t('trash.purge')}
          </MenuItem>
        )}
      </RowMenu>
    </>
  );
};

export const TrashLine = ({ thing }: { thing: Trashed }) => {
  const words = useTrashWords();
  const timeLeft = words.goes(thing);

  return (
    <RowLine className="sm:hidden">
      {words.deleted(thing)} ·{' '}
      <span className={timeLeft.isSoon ? 'text-danger' : undefined}>{timeLeft.text}</span>
    </RowLine>
  );
};
