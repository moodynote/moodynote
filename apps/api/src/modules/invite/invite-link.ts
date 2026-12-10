import { INVITE_LIFETIME_DAYS, invitePath } from '@moodynote/shared-types';
import { createHash, randomBytes } from 'node:crypto';
import type { MailMessage } from '../mail/mail.service';
import { escapeHtml } from '../instance/smtp.service';

export const newInviteToken = (): string => randomBytes(32).toString('base64url');

// A fast hash is enough: the token is random, not a password.
export const hashInviteToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

export const inviteLink = (publicUrl: string, token: string): string =>
  `${publicUrl.replace(/\/+$/, '')}${invitePath(token)}`;

export const inviteExpiry = (sentAt: Date): Date =>
  new Date(sentAt.getTime() + INVITE_LIFETIME_DAYS * 24 * 60 * 60_000);

export const inviteEmail = ({
  instanceName,
  invitedBy,
  link,
}: {
  instanceName: string;
  invitedBy: string | null;
  link: string;
}): Omit<MailMessage, 'to'> => {
  const invitedSentence = `${invitedBy ?? 'An administrator'} invited you to ${instanceName}.`;
  const validitySentence = `The link works for ${String(INVITE_LIFETIME_DAYS)} days.`;
  const mutedColorStyle = 'color:#6b6b6b';
  return {
    subject: invitedSentence.slice(0, -1),
    text: [invitedSentence, `Create your account: ${link}`, validitySentence].join('\n\n'),
    html: [
      '<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;font-size:15px;line-height:1.45;color:#1f1f1f">',
      `<p style="margin:0 0 18px"><strong>${escapeHtml(invitedSentence)}</strong></p>`,
      `<p style="margin:0 0 18px"><a href="${escapeHtml(link)}">Create your account</a></p>`,
      `<p style="margin:24px 0 0;font-size:13px;${mutedColorStyle}">${escapeHtml(validitySentence)}</p>`,
      '</div>',
    ].join(''),
  };
};

export const acceptedMetadata = (invite: {
  id: string;
  globalRole: string;
  workspaceId: string | null;
  workspaceRole: string | null;
}): Record<string, string> => ({
  inviteId: invite.id,
  globalRole: invite.globalRole,
  ...(invite.workspaceId === null || invite.workspaceRole === null
    ? {}
    : { workspaceId: invite.workspaceId, workspaceRole: invite.workspaceRole }),
});
