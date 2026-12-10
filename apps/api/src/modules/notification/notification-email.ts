import { notificationPath, type Notification, type WorkspaceRole } from '@moodynote/shared-types';
import { escapeHtml } from '../instance/smtp.service';

const ROLE_LABELS: Record<WorkspaceRole, string> = {
  owner: 'Owner',
  editor: 'Editor',
  commenter: 'Commenter',
  viewer: 'Viewer',
};

export const sentenceOf = (notification: Notification): string => {
  const name = notification.actor?.name ?? 'Someone';
  const { payload } = notification;
  if (payload.kind === 'workspace') {
    return payload.change === 'added'
      ? `${name} added you to ${payload.workspaceName} as ${ROLE_LABELS[payload.role]}`
      : `${name} made you ${ROLE_LABELS[payload.role]} in ${payload.workspaceName}`;
  }
  if (payload.kind === 'comment') return `${name} replied in a thread you wrote in`;
  return payload.source === 'note'
    ? `${name} mentioned you in a note`
    : `${name} mentioned you in a comment`;
};

export type Email = { subject: string; text: string; html: string };

const pluralize = (count: number, one: string, many: string): string =>
  `${String(count)} ${count === 1 ? one : many}`;

export const notificationEmail = (
  notifications: readonly Notification[],
  { publicUrl, isDigest }: { publicUrl: string; isDigest: boolean },
): Email => {
  const baseUrl = publicUrl.replace(/\/+$/, '');
  const entries = notifications.map((notification) => ({
    sentence: sentenceOf(notification),
    where:
      notification.payload.kind === 'workspace'
        ? null
        : `on ${notification.boardTitle ?? notification.payload.boardTitle}`,
    excerpt:
      notification.payload.kind !== 'workspace' && notification.payload.excerpt !== ''
        ? notification.payload.excerpt
        : null,
    link: `${baseUrl}${notificationPath(notification.payload)}`,
  }));
  const settingsUrl = `${baseUrl}/settings`;
  const firstEntry = entries[0];
  const subject = isDigest
    ? `Daily summary: ${pluralize(entries.length, 'notification', 'notifications')}`
    : entries.length === 1 && firstEntry !== undefined
      ? firstEntry.sentence
      : `${pluralize(entries.length, 'new notification', 'new notifications')}`;

  const text = [
    ...entries.map((entry) =>
      [
        entry.sentence,
        entry.where,
        entry.excerpt === null ? null : `“${entry.excerpt}”`,
        entry.link,
      ]
        .filter((line) => line !== null)
        .join('\n'),
    ),
    `Notification settings: ${settingsUrl}`,
  ].join('\n\n');

  const mutedStyle = 'color:#6b6b6b';
  const html = [
    '<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;font-size:15px;line-height:1.45;color:#1f1f1f">',
    ...entries.map(
      (entry) =>
        `<p style="margin:0 0 18px"><strong>${escapeHtml(entry.sentence)}</strong>` +
        (entry.where === null
          ? ''
          : `<br><span style="${mutedStyle}">${escapeHtml(entry.where)}</span>`) +
        (entry.excerpt === null
          ? ''
          : `<br><span style="${mutedStyle}">“${escapeHtml(entry.excerpt)}”</span>`) +
        `<br><a href="${escapeHtml(entry.link)}">Open</a></p>`,
    ),
    `<p style="margin:24px 0 0;font-size:13px;${mutedStyle}"><a href="${escapeHtml(settingsUrl)}" style="${mutedStyle}">Notification settings</a></p>`,
    '</div>',
  ].join('');

  return { subject, text, html };
};
