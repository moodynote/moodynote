import { inviteTokenOf, inviteTokenSchema } from '@moodynote/shared-types';
import {
  hashInviteToken,
  inviteEmail,
  inviteExpiry,
  inviteLink,
  newInviteToken,
} from './invite-link';

describe('an invite link', () => {
  it('carries a fresh token of the shape the routes accept, every time', () => {
    const first = newInviteToken();
    const second = newInviteToken();

    expect(first).not.toBe(second);
    expect(first).toHaveLength(43);
    expect(inviteTokenSchema.safeParse(first).success).toBe(true);
  });

  it('stores only a hash of the token, the same each time it is worked out', () => {
    const token = newInviteToken();

    expect(hashInviteToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashInviteToken(token)).toBe(hashInviteToken(token));
    expect(hashInviteToken(token)).not.toContain(token);
  });

  it('opens on the web app at an address it reads the token back from', () => {
    const link = inviteLink('https://moody.example.com/', 'abcdefghijklmnopqrstuv');

    expect(link).toBe('https://moody.example.com/invite/abcdefghijklmnopqrstuv');
    expect(inviteTokenOf(new URL(link).pathname)).toBe('abcdefghijklmnopqrstuv');
  });

  it('works for seven days from when it was sent', () => {
    expect(inviteExpiry(new Date('2026-11-13T10:00:00Z')).toISOString()).toBe(
      '2026-11-20T10:00:00.000Z',
    );
  });
});

describe('the invite email', () => {
  it('says who invited whom where, with the link and how long it works', () => {
    const email = inviteEmail({
      instanceName: 'Studio',
      invitedBy: 'Ada',
      link: 'https://moody.example.com/invite/abc',
    });

    expect(email.subject).toBe('Ada invited you to Studio');
    expect(email.text).toBe(
      [
        'Ada invited you to Studio.',
        'Create your account: https://moody.example.com/invite/abc',
        'The link works for 7 days.',
      ].join('\n\n'),
    );
    expect(email.html).toContain('<a href="https://moody.example.com/invite/abc">');
  });

  it('names an administrator when the sender is gone, and escapes what it quotes', () => {
    const email = inviteEmail({ instanceName: 'R&D <art>', invitedBy: null, link: 'https://x/y' });

    expect(email.subject).toBe('An administrator invited you to R&D <art>');
    expect(email.html).toContain('R&#38;D &#60;art&#62;');
    expect(email.html).not.toContain('<art>');
  });
});
