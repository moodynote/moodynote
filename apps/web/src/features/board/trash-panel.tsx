import type { BoardId, ElementId, TrashedCard } from '@moodynote/shared-types';
import { Button, ConfirmPopover } from '@moodynote/ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../../lib/error-message';
import { InlineLoading } from '../../shell/app-loading';
import { useCardTrash, usePurgeCards, useTrashPanel } from './use-card-trash';

type Moment = { deletedAt: string; cards: TrashedCard[] };

// Groups consecutive cards only: the list arrives sorted, latest deletion first.
const groupByMoment = (cards: readonly TrashedCard[]): Moment[] => {
  const moments: Moment[] = [];
  for (const card of cards) {
    const lastMoment = moments.at(-1);
    if (lastMoment?.deletedAt === card.deletedAt) lastMoment.cards.push(card);
    else moments.push({ deletedAt: card.deletedAt, cards: [card] });
  }
  return moments;
};

export const TrashPanel = ({
  boardId,
  canEdit,
  canPurge,
  onRestore,
}: {
  boardId: BoardId | undefined;
  canEdit: boolean;
  canPurge: boolean;
  onRestore: (cards: TrashedCard[], trash: TrashedCard[]) => Promise<void>;
}) => {
  const { t, i18n } = useTranslation();
  const setOpen = useTrashPanel((state) => state.setOpen);
  const trash = useCardTrash(boardId, true);
  const purge = usePurgeCards(boardId);
  const [restoredIds, setRestoredIds] = useState<ReadonlySet<ElementId>>(new Set());
  const [restoringMoment, setRestoringMoment] = useState<string | null>(null);
  const [restoreError, setRestoreError] = useState<unknown>(null);

  const dateFormat = new Intl.DateTimeFormat(i18n.language, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  const trashedCards = trash.data ?? [];
  const moments = groupByMoment(trashedCards.filter((card) => !restoredIds.has(card.id)));
  const nameOf = (card: TrashedCard): string =>
    card.label.trim() === '' ? t(`elementType.${card.type}`) : card.label.trim();

  const restore = (moment: Moment) => {
    setRestoringMoment(moment.deletedAt);
    setRestoreError(null);
    onRestore(moment.cards, trashedCards)
      .then(() =>
        setRestoredIds((current) => new Set([...current, ...moment.cards.map(({ id }) => id)])),
      )
      .catch((error: unknown) => setRestoreError(error))
      .finally(() => setRestoringMoment(null));
  };

  return (
    <aside
      data-board-panel
      aria-label={t('trash.title')}
      className="pointer-events-auto absolute bottom-24 right-3 top-3 z-[var(--z-chrome)] flex w-80 max-sm:left-3 max-sm:w-auto animate-panel-in flex-col rounded-panel bg-surface shadow-floating group-data-[state=closed]/presence:animate-panel-out"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <header className="flex items-center justify-between border-b border-border px-4 py-2">
        <h2 className="font-display text-lg">{t('trash.title')}</h2>
        <Button onClick={() => setOpen(false)} size="sm" variant="ghost">
          {t('common.close')}
        </Button>
      </header>

      {(restoreError ?? purge.error) !== null && (
        <p className="border-b border-border px-4 py-2 text-sm text-danger" role="alert">
          {errorMessage(restoreError ?? purge.error, t)}
        </p>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="overflow-clip">
          {trash.isPending && <InlineLoading />}
          {trash.isError && (
            <p className="p-4 text-sm text-danger" role="alert">
              {errorMessage(trash.error, t)}
            </p>
          )}
          {trash.isSuccess && moments.length === 0 && (
            <p className="p-4 text-sm text-foreground-muted">{t('trash.empty')}</p>
          )}
          {moments.length > 0 && (
            <ul aria-label={t('trash.title')} className="divide-y divide-surface-muted">
              {moments.map((moment, index) => {
                const firstCard = moment.cards[0];
                if (firstCard === undefined) return null;
                return (
                  <li
                    className="flex animate-row-in items-center gap-1 px-4 py-2.5"
                    key={moment.deletedAt}
                    style={{
                      animationDelay: `calc(var(--row-lead) + ${String(Math.min(index, 10))} * var(--row-stagger))`,
                    }}
                  >
                    <div className="min-w-0 flex-1">
                      <span className="block truncate text-sm">
                        {moment.cards.length > 1
                          ? t('trash.cardAndMore', {
                              name: nameOf(firstCard),
                              count: moment.cards.length - 1,
                            })
                          : nameOf(firstCard)}
                      </span>
                      <span className="block truncate text-xs text-foreground-muted">
                        {dateFormat.format(new Date(moment.deletedAt))}
                      </span>
                    </div>
                    {canEdit && (
                      <Button
                        disabled={restoringMoment !== null}
                        onClick={() => restore(moment)}
                        size="sm"
                        variant="secondary"
                      >
                        {restoringMoment === moment.deletedAt
                          ? t('common.working')
                          : t('trash.restore')}
                      </Button>
                    )}
                    {canPurge && (
                      <ConfirmPopover
                        cancelLabel={t('common.cancel')}
                        confirmLabel={t('trash.purge')}
                        detail={nameOf(firstCard)}
                        onConfirm={() => purge.mutate(moment.cards.map(({ id }) => id))}
                        question={t('trash.purgeCardsQuestion', { count: moment.cards.length })}
                        trigger={
                          <Button
                            aria-label={t('trash.purge')}
                            size="sm"
                            title={t('trash.purge')}
                            variant="ghost"
                          >
                            ×
                          </Button>
                        }
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </aside>
  );
};
