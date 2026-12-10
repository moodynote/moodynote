import { describe, expect, it } from 'vitest';
import { invitePath, inviteTokenOf } from './invite.js';

describe('the address of an invite', () => {
  it('carries its token, read back from the path', () => {
    const token = 'Ab3_-xYz0123456789abcdefghijklmnopqrstuvwxy';

    expect(invitePath(token)).toBe(`/invite/${token}`);
    expect(inviteTokenOf(invitePath(token))).toBe(token);
    expect(inviteTokenOf(`${invitePath(token)}/`)).toBe(token);
  });

  it('is nothing else', () => {
    expect(inviteTokenOf('/')).toBeNull();
    expect(inviteTokenOf('/invite/')).toBeNull();
    expect(inviteTokenOf('/invite/short')).toBeNull();
    expect(inviteTokenOf('/invite/has spaces in it, not a token')).toBeNull();
    expect(inviteTokenOf('/invite/abcdefghijklmnopqrstuv/more')).toBeNull();
    expect(inviteTokenOf('/w/abcdefghijklmnopqrstuv')).toBeNull();
  });
});
