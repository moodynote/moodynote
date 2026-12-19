import {
  VERSION_LABEL_MAX,
  type BoardId,
  type BoardVersion,
  type BoardVersionId,
} from '@moodynote/shared-types';
import { Button, ConfirmPopover, TextField, cn } from '@moodynote/ui';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../../lib/error-message';
import { InlineLoading } from '../../shell/app-loading';
import { useDeleteVersion, useHistoryPanel, useRenameVersion, useVersions } from './use-versions';
import { versionDays, type VersionDay } from './version-days';

const MAX_STAGGERED_ROWS = 10;

export const versionTime = (version: BoardVersion, language: string): string => {
  const createdAt = new Date(version.createdAt);
  return new Intl.DateTimeFormat(language, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    ...(createdAt.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }),
  }).format(createdAt);
};

const clockTime = (version: BoardVersion, language: string): string =>
  new Intl.DateTimeFormat(language, { timeStyle: 'short' }).format(new Date(version.createdAt));

const SectionLabel = ({ children }: { children: string }) => (
  <h3 className="px-4 pb-1 pt-3 text-xs font-semibold text-foreground-muted">{children}</h3>
);

const Pencil = () => (
  <svg
    aria-hidden="true"
    className="size-3.5"
    fill="none"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth={1.5}
    viewBox="0 0 24 24"
  >
    <path d="M4 20h4L19 9l-4-4L4 16v4Z" />
    <path d="m13.5 6.5 4 4" />
  </svg>
);

export const HistoryPanel = ({
  boardId,
  canEdit,
  mayChange,
  viewingVersionId,
  saving,
  onSave,
  onView,
}: {
  boardId: BoardId | undefined;
  canEdit: boolean;
  mayChange: (version: BoardVersion) => boolean;
  viewingVersionId: BoardVersion['id'] | null;
  saving: boolean;
  onSave: (label: string | null) => void;
  onView: (version: BoardVersion) => void;
}) => {
  const { t, i18n } = useTranslation();
  const setHistoryOpen = useHistoryPanel((state) => state.setOpen);
  const versions = useVersions(boardId, true);
  const deleteVersion = useDeleteVersion(boardId);
  const renameVersion = useRenameVersion(boardId);
  const [label, setLabel] = useState('');
  const [renamingId, setRenamingId] = useState<BoardVersionId | null>(null);
  const [draftLabel, setDraftLabel] = useState('');

  const submitNewVersion = (event: FormEvent) => {
    event.preventDefault();
    onSave(label.trim() === '' ? null : label.trim());
    setLabel('');
  };

  const submitRename = (event: FormEvent) => {
    event.preventDefault();
    if (renamingId === null || draftLabel.trim() === '') return;
    renameVersion.mutate({ versionId: renamingId, label: draftLabel.trim() });
    setRenamingId(null);
  };

  const mutationError = renameVersion.error ?? deleteVersion.error;
  const allVersions = versions.data ?? [];
  const savedVersions = allVersions.filter((version) => version.manual);
  const days = versionDays(
    allVersions.filter((version) => !version.manual),
    new Date(),
  );
  const dayName = (when: VersionDay['when']): string =>
    when === 'today'
      ? t('common.today')
      : when === 'yesterday'
        ? t('common.yesterday')
        : new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' }).format(when);

  let rowIndex = 0;
  const renderRow = (version: BoardVersion) => (
    <li
      className={cn(
        'flex animate-row-in items-center gap-1 px-4 py-2.5',
        version.id === viewingVersionId && 'bg-surface-muted',
      )}
      key={version.id}
      style={{
        animationDelay: `calc(var(--row-lead) + ${String(Math.min(rowIndex++, MAX_STAGGERED_ROWS))} * var(--row-stagger))`,
      }}
    >
      {renamingId === version.id ? (
        <form className="flex min-w-0 flex-1 items-center gap-1" onSubmit={submitRename}>
          <input
            aria-label={t('history.name')}
            autoFocus
            className="h-8 min-w-0 flex-1 rounded-full bg-field px-3 text-sm text-foreground shadow-well focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-accent"
            maxLength={VERSION_LABEL_MAX}
            onChange={(event) => setDraftLabel(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') setRenamingId(null);
            }}
            value={draftLabel}
          />
          <Button disabled={draftLabel.trim() === ''} size="sm" type="submit" variant="secondary">
            {t('common.save')}
          </Button>
        </form>
      ) : (
        <>
          <button
            className="min-w-0 flex-1 text-left"
            onClick={() => onView(version)}
            type="button"
          >
            <span className="block truncate text-sm">
              {version.manual
                ? (version.label ?? versionTime(version, i18n.language))
                : clockTime(version, i18n.language)}
            </span>
            <span className="block truncate text-xs text-foreground-muted">
              {[
                version.manual && version.label !== null
                  ? versionTime(version, i18n.language)
                  : null,
                version.createdBy?.name ?? null,
                t('history.elements', { count: version.elementCount }),
              ]
                .filter((part) => part !== null)
                .join(' · ')}
            </span>
          </button>
          {mayChange(version) && (
            <Button
              aria-label={version.label === null ? t('history.nameIt') : t('history.rename')}
              onClick={() => {
                setDraftLabel(version.label ?? '');
                setRenamingId(version.id);
              }}
              size="sm"
              title={version.label === null ? t('history.nameIt') : t('history.rename')}
              variant="ghost"
            >
              <Pencil />
            </Button>
          )}
          {version.manual && mayChange(version) && (
            <ConfirmPopover
              cancelLabel={t('common.cancel')}
              confirmLabel={t('common.delete')}
              detail={version.label ?? versionTime(version, i18n.language)}
              onConfirm={() => deleteVersion.mutate(version.id)}
              question={t('history.deleteConfirm')}
              trigger={
                <Button
                  aria-label={t('history.delete')}
                  size="sm"
                  title={t('history.delete')}
                  variant="ghost"
                >
                  ×
                </Button>
              }
            />
          )}
        </>
      )}
    </li>
  );

  return (
    <aside
      data-board-panel
      aria-label={t('history.title')}
      className="pointer-events-auto absolute bottom-24 right-3 top-3 z-[var(--z-chrome)] flex w-80 max-sm:left-3 max-sm:w-auto animate-panel-in flex-col rounded-panel bg-surface shadow-floating group-data-[state=closed]/presence:animate-panel-out"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <header className="flex items-center justify-between border-b border-border px-4 py-2">
        <h2 className="font-display text-lg">{t('history.title')}</h2>
        <Button onClick={() => setHistoryOpen(false)} size="sm" variant="ghost">
          {t('common.close')}
        </Button>
      </header>

      {canEdit && (
        <form
          className="flex items-end gap-2 border-b border-border p-3"
          noValidate
          onSubmit={submitNewVersion}
        >
          <div className="min-w-0 flex-1">
            <TextField
              label={t('history.name')}
              maxLength={VERSION_LABEL_MAX}
              onChange={(event) => setLabel(event.target.value)}
              value={label}
            />
          </div>
          <Button disabled={saving} size="sm" type="submit" variant="secondary">
            {saving ? t('common.working') : t('history.save')}
          </Button>
        </form>
      )}

      {mutationError !== null && (
        <p className="border-b border-border px-4 py-2 text-sm text-danger" role="alert">
          {errorMessage(mutationError, t)}
        </p>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div
          // Rows still animating in stand lower and would otherwise flash the scrollbar.
          className="overflow-clip"
        >
          {versions.isPending && <InlineLoading />}
          {versions.isError && (
            <p className="p-4 text-sm text-danger" role="alert">
              {errorMessage(versions.error, t)}
            </p>
          )}
          {versions.isSuccess && versions.data.length === 0 && (
            <p className="p-4 text-sm text-foreground-muted">{t('history.empty')}</p>
          )}
          {savedVersions.length > 0 && (
            <section aria-label={t('history.saved')}>
              <SectionLabel>{t('history.saved')}</SectionLabel>
              <ul className="divide-y divide-surface-muted">{savedVersions.map(renderRow)}</ul>
            </section>
          )}
          {days.length > 0 && (
            <section aria-label={t('history.automatic')}>
              <SectionLabel>{t('history.automatic')}</SectionLabel>
              {days.map((day) => (
                <div key={day.versions[0]?.id ?? 'day'}>
                  <h4 className="px-4 pb-1 pt-2 text-xs text-foreground-muted">
                    {dayName(day.when)}
                  </h4>
                  <ul className="divide-y divide-surface-muted">{day.versions.map(renderRow)}</ul>
                </div>
              ))}
            </section>
          )}
        </div>
      </div>
    </aside>
  );
};

export const VersionBanner = ({
  version,
  canEdit,
  restoring,
  onRestore,
  onBack,
}: {
  version: BoardVersion;
  canEdit: boolean;
  restoring: boolean;
  onRestore: () => void;
  onBack: () => void;
}) => {
  const { t, i18n } = useTranslation();
  return (
    <div
      className="pointer-events-auto absolute left-1/2 top-3 z-[var(--z-chrome)] flex -translate-x-1/2 items-center gap-3 animate-toolbar-in rounded-full border border-accent bg-surface py-1.5 pl-4 pr-1.5 text-sm shadow-floating"
      onPointerDown={(event) => event.stopPropagation()}
      role="status"
    >
      <span className="min-w-0 max-w-80 truncate">
        {t('history.viewing', { when: version.label ?? versionTime(version, i18n.language) })}
      </span>
      {canEdit && (
        <Button
          className="shrink-0 whitespace-nowrap"
          disabled={restoring}
          onClick={onRestore}
          size="sm"
          variant="primary"
        >
          {restoring ? t('common.working') : t('history.restore')}
        </Button>
      )}
      <Button className="shrink-0 whitespace-nowrap" onClick={onBack} size="sm" variant="ghost">
        {t('history.back')}
      </Button>
    </div>
  );
};
