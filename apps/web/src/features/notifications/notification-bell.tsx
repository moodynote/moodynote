import type { Notification } from '@moodynote/shared-types';
import { Menu, MenuItem, cn } from '@moodynote/ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';
import { Avatar } from '../../shell/avatar';
import { MenuTriggerButton } from '../../shell/menu-trigger';
import { writtenAgo } from '../board/comments';
import { destinationOf } from './destination';
import {
  useMarkNotificationsRead,
  useNotifications,
  useRemoveNotifications,
} from './use-notifications';

const MAX_BADGE_COUNT = 9;

export const NotificationBell = () => {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const notificationsQuery = useNotifications();
  const markRead = useMarkNotificationsRead();
  const remove = useRemoveNotifications();
  const [unreadWhenOpened, setUnreadWhenOpened] = useState<ReadonlySet<string>>(new Set());
  const notifications = notificationsQuery.data?.items ?? [];
  const unreadCount = notificationsQuery.data?.unread ?? 0;

  const onOpenChange = (isOpen: boolean) => {
    if (!isOpen) return;
    setUnreadWhenOpened(
      new Set(
        notifications
          .filter((notification) => notification.readAt === null)
          .map((notification) => notification.id),
      ),
    );
    if (unreadCount > 0) markRead.mutate();
  };

  return (
    <div className="shrink-0">
      <Menu
        align="end"
        className="w-[min(22rem,calc(100vw-1rem))] py-0"
        onOpenChange={onOpenChange}
        trigger={
          <MenuTriggerButton
            aria-label={
              unreadCount === 0
                ? t('notification.bell')
                : t('notification.bellUnread', { count: unreadCount })
            }
            className="relative size-9 justify-center px-0 text-foreground-muted hover:text-foreground max-sm:size-11 max-sm:rounded-control max-sm:[&_svg]:size-6"
            data-unread={unreadCount}
          >
            <BellGlyph />
            {unreadCount > 0 && (
              <span
                aria-hidden
                className={cn(
                  'absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full',
                  'bg-accent px-1 text-[10px] font-semibold leading-none text-accent-foreground',
                )}
              >
                {unreadCount > MAX_BADGE_COUNT ? `${String(MAX_BADGE_COUNT)}+` : unreadCount}
              </span>
            )}
          </MenuTriggerButton>
        }
      >
        <div className="flex items-center justify-between gap-2 border-b border-border py-1 pl-3 pr-1">
          <p className="py-1 font-display text-sm">{t('notification.title')}</p>
          {notifications.length > 0 && (
            <MenuItem
              className="w-auto rounded-full px-2.5 py-1 text-xs text-foreground-muted data-[highlighted]:text-foreground"
              onSelect={() => remove.mutate(null)}
            >
              {t('notification.clearAll')}
            </MenuItem>
          )}
        </div>
        {notifications.length === 0 ? (
          <p className="px-3 py-4 text-sm text-foreground-muted">{t('notification.empty')}</p>
        ) : (
          <div className="max-h-[min(28rem,70vh)] overflow-y-auto">
            {notifications.map((notification) => (
              <NotificationRow
                isNew={unreadWhenOpened.has(notification.id)}
                notification={notification}
                key={notification.id}
                onOpen={() => void navigate(destinationOf(notification))}
                onRemove={() => remove.mutate(notification.id)}
              />
            ))}
          </div>
        )}
      </Menu>
    </div>
  );
};

const NotificationRow = ({
  notification,
  isNew,
  onOpen,
  onRemove,
}: {
  notification: Notification;
  isNew: boolean;
  onOpen: () => void;
  onRemove: () => void;
}) => {
  const { t, i18n } = useTranslation();
  const { payload } = notification;
  const actorName = notification.actor?.name ?? t('notification.someone');
  const timeAgo =
    writtenAgo(notification.createdAt, Date.now(), i18n.language) ?? t('comment.justNow');
  const message =
    payload.kind === 'workspace'
      ? t(payload.change === 'added' ? 'notification.added' : 'notification.role', {
          name: actorName,
          workspace: payload.workspaceName,
          role: t(`role.${payload.role}`),
        })
      : payload.kind === 'comment'
        ? t('notification.replied', { name: actorName })
        : t(
            payload.source === 'note' ? 'notification.mentionNote' : 'notification.mentionComment',
            {
              name: actorName,
            },
          );
  const placeAndTime =
    payload.kind === 'workspace'
      ? timeAgo
      : `${t('notification.on', { board: notification.boardTitle ?? payload.boardTitle })} · ${timeAgo}`;

  return (
    <MenuItem
      className="group/row items-start justify-start gap-2.5 py-2.5 pl-3 pr-1.5"
      onKeyDown={(event) => {
        if (event.key !== 'Delete' && event.key !== 'Backspace') return;
        event.preventDefault();
        onRemove();
      }}
      onSelect={onOpen}
    >
      <Avatar
        className="size-8 shrink-0 text-sm"
        name={notification.actor?.name ?? '?'}
        url={notification.actor?.avatarUrl ?? null}
      />
      <span className="min-w-0 flex-1">
        <span className="block text-sm leading-snug">{message}</span>
        <span className="block truncate text-xs text-foreground-muted">{placeAndTime}</span>
        {payload.kind !== 'workspace' && payload.excerpt !== '' && (
          <span className="mt-0.5 line-clamp-2 block text-xs text-foreground-muted">
            “{payload.excerpt}”
          </span>
        )}
      </span>
      <span className="relative -my-0.5 flex size-6 shrink-0 items-center justify-center">
        {isNew && (
          <span
            aria-label={t('notification.new')}
            className={cn(
              'size-2 rounded-full bg-accent transition-opacity',
              'group-hover/row:opacity-0 group-data-[highlighted]/row:opacity-0',
              '[@media(hover:none)]:opacity-0',
            )}
          />
        )}
        <button
          aria-label={t('notification.remove')}
          className={cn(
            'absolute inset-0 flex items-center justify-center rounded-item text-foreground-muted',
            'transition-[opacity,color,background-color] hover:bg-surface-muted hover:text-foreground',
            'opacity-0 group-hover/row:opacity-100 group-data-[highlighted]/row:opacity-100',
            '[@media(hover:none)]:opacity-100',
          )}
          onClick={(event) => {
            event.stopPropagation();
            onRemove();
          }}
          tabIndex={-1}
          type="button"
        >
          <span aria-hidden className="text-base leading-none">
            ×
          </span>
        </button>
      </span>
    </MenuItem>
  );
};

const BellGlyph = () => (
  <svg
    aria-hidden="true"
    className="size-5"
    fill="none"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth={1.5}
    viewBox="0 0 24 24"
  >
    <path d="M10.27 21a2 2 0 0 0 3.46 0" />
    <path d="M3.26 15.33A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.67C19.41 13.96 18 12.5 18 8A6 6 0 0 0 6 8c0 4.5-1.41 5.96-2.74 7.33" />
  </svg>
);
