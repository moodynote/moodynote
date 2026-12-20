import {
  hasWorkspaceRole,
  type BoardId,
  type ShareLink,
  type WorkspaceId,
} from '@moodynote/shared-types';
import { Button, Presence, TextField, cn } from '@moodynote/ui';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { create } from 'zustand';
import { errorMessage, fieldErrors } from '../../lib/error-message';
import { useCommands } from '../commands/commands';
import { useWorkspaces } from '../workspace/use-workspaces';
import { shareAddress, useBoardShares, useCreateShare, useRevokeShare } from './use-shares';

export const ShareGlyph = () => (
  <svg
    aria-hidden="true"
    className="size-4"
    fill="none"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth={1.5}
    viewBox="0 0 24 24"
  >
    <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
    <path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
  </svg>
);

export const useSharePanel = create<{ open: boolean; setOpen: (open: boolean) => void }>((set) => ({
  open: false,
  setOpen: (open) => set({ open }),
}));

const endOfLocalDay = (day: string): string => new Date(`${day}T23:59:59`).toISOString();

const ShareRow = ({
  link,
  onRevoke,
  revoking,
}: {
  link: ShareLink;
  onRevoke: () => void;
  revoking: boolean;
}) => {
  const { t, i18n } = useTranslation();
  const [copied, setCopied] = useState(false);
  const address = shareAddress(link);
  const details = [
    link.hasPassword ? t('share.withPassword') : null,
    link.expiresAt === null
      ? null
      : t('share.until', {
          date: new Date(link.expiresAt).toLocaleDateString(i18n.language, {
            day: 'numeric',
            month: 'short',
          }),
        }),
    link.createdBy === null ? null : t('share.by', { name: link.createdBy.name }),
  ].filter((part) => part !== null);

  return (
    <li className="flex items-center gap-3 py-2" data-share-address={address}>
      <div className="min-w-0 flex-1">
        <p className="truncate font-mono text-xs text-foreground-muted" title={address}>
          {address.replace(/^https?:\/\//, '')}
        </p>
        {details.length > 0 && (
          <p className="truncate text-xs text-foreground-muted">{details.join(' · ')}</p>
        )}
      </div>
      <button
        className="shrink-0 rounded-item px-2 py-1 text-sm text-accent hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-accent"
        onClick={() => {
          void navigator.clipboard.writeText(address).then(
            () => {
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1400);
            },
            () => undefined,
          );
        }}
        type="button"
      >
        {copied ? t('share.copied') : t('share.copy')}
      </button>
      {link.revocable && (
        <button
          className="shrink-0 rounded-item px-2 py-1 text-sm text-foreground-muted hover:bg-surface-muted hover:text-danger focus-visible:outline-2 focus-visible:outline-accent"
          disabled={revoking}
          onClick={onRevoke}
          type="button"
        >
          {t('share.revoke')}
        </button>
      )}
    </li>
  );
};

const useCanShare = (workspaceId: WorkspaceId): boolean => {
  const role = useWorkspaces().data?.find((entry) => entry.id === workspaceId)?.role;

  return role !== undefined && hasWorkspaceRole(role, 'editor');
};

export const ShareButton = ({ workspaceId }: { workspaceId: WorkspaceId }) => {
  const { t } = useTranslation();
  const isOpen = useSharePanel((state) => state.open);
  const setOpen = useSharePanel((state) => state.setOpen);
  const canShare = useCanShare(workspaceId);
  useCommands('bar-share', () =>
    canShare
      ? [
          {
            id: 'share',
            group: 'board',
            label: t('share.title'),
            keywords: t('commands.words.share'),
            run: () => setOpen(true),
          },
        ]
      : [],
  );

  if (!canShare) return null;

  return (
    <button
      aria-expanded={isOpen}
      aria-label={t('share.title')}
      className={cn(
        'flex h-8 min-w-8 shrink-0 items-center justify-center gap-1.5 rounded-item px-2 text-sm',
        'transition-colors focus-visible:outline-2 focus-visible:outline-offset-2',
        'focus-visible:outline-accent',
        isOpen
          ? 'bg-accent/15 text-accent'
          : 'text-foreground-muted hover:bg-surface-muted hover:text-foreground',
      )}
      data-share-toggle
      onClick={() => setOpen(!isOpen)}
      title={t('share.title')}
      type="button"
    >
      <ShareGlyph />
      <span className="max-md:hidden">{t('share.title')}</span>
    </button>
  );
};

export const SharePanel = ({
  workspaceId,
  boardId,
}: {
  workspaceId: WorkspaceId;
  boardId: BoardId;
}) => {
  const { t } = useTranslation();
  const open = useSharePanel((state) => state.open);
  const setOpen = useSharePanel((state) => state.setOpen);
  const canShare = useCanShare(workspaceId);
  const panel = useRef<HTMLDivElement>(null);
  const links = useBoardShares(boardId, open);
  const createShare = useCreateShare(boardId);
  const revokeShare = useRevokeShare();
  const [password, setPassword] = useState('');
  const [expiryDate, setExpiryDate] = useState('');

  useEffect(() => {
    if (!open) return undefined;
    const onPress = (event: PointerEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const isOnPanel = panel.current?.contains(target) === true;
      const isOnButton = (target?.closest('[data-share-toggle]') ?? null) !== null;
      if (!isOnPanel && !isOnButton) setOpen(false);
    };
    document.addEventListener('pointerdown', onPress, true);
    return () => document.removeEventListener('pointerdown', onPress, true);
  }, [open, setOpen]);
  useEffect(() => () => setOpen(false), [setOpen]);

  if (!canShare) return null;

  const errors = fieldErrors(createShare.error, t);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    createShare.mutate(
      {
        password: password === '' ? null : password,
        expiresAt: expiryDate === '' ? null : endOfLocalDay(expiryDate),
      },
      {
        onSuccess: () => {
          setPassword('');
          setExpiryDate('');
        },
      },
    );
  };

  return (
    <Presence present={open}>
      {open && (
        <div
          aria-label={t('share.title')}
          className={cn(
            'fixed right-4 top-16 z-[var(--z-chrome)] flex max-h-[min(75vh,40rem)] w-[min(26rem,calc(100vw-2rem))]',
            'animate-panel-in flex-col gap-4 overflow-y-auto rounded-panel bg-surface p-5 shadow-floating',
            'group-data-[state=closed]/presence:animate-panel-out',
          )}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.stopPropagation();
              setOpen(false);
            }
          }}
          ref={panel}
          role="dialog"
        >
          <form className="flex flex-col gap-3" noValidate onSubmit={submit}>
            <TextField
              autoComplete="new-password"
              error={errors.password}
              label={t('share.password')}
              onChange={(event) => setPassword(event.target.value)}
              type="password"
              value={password}
            />
            <TextField
              error={errors.expiresAt}
              label={t('share.expires')}
              onChange={(event) => setExpiryDate(event.target.value)}
              type="date"
              value={expiryDate}
            />
            {createShare.isError && Object.keys(errors).length === 0 && (
              <p className="text-sm text-danger" role="alert">
                {errorMessage(createShare.error, t)}
              </p>
            )}
            <Button disabled={createShare.isPending} type="submit" variant="primary">
              {t('share.create')}
            </Button>
          </form>

          <div>
            {links.isSuccess && links.data.length === 0 && (
              <p className="text-sm text-foreground-muted">{t('share.none')}</p>
            )}
            {links.isSuccess && links.data.length > 0 && (
              <ul aria-label={t('share.live')} className="divide-y divide-border">
                {links.data.map((link) => (
                  <ShareRow
                    key={link.id}
                    link={link}
                    onRevoke={() => revokeShare.mutate({ boardId, id: link.id })}
                    revoking={revokeShare.isPending}
                  />
                ))}
              </ul>
            )}
          </div>

          <Link
            className="text-sm text-accent hover:underline"
            onClick={() => setOpen(false)}
            to={`/w/${workspaceId}/settings/shares`}
          >
            {t('share.all')}
          </Link>
        </div>
      )}
    </Presence>
  );
};
