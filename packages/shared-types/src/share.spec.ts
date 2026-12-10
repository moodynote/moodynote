import { describe, expect, it } from 'vitest';
import { shareLinkCreateSchema, sharePath, shareTokenOf } from './share.js';

const TOKEN = 'a'.repeat(40) + '_-9';

describe('a link on the web app', () => {
  it('is read back from its own address, and from nothing else', () => {
    expect(shareTokenOf(sharePath(TOKEN))).toBe(TOKEN);
    expect(shareTokenOf(`${sharePath(TOKEN)}/`)).toBe(TOKEN);
    expect(shareTokenOf('/s/short')).toBeNull();
    expect(shareTokenOf(`/w/${TOKEN}`)).toBeNull();
    expect(shareTokenOf(`/s/${TOKEN}/more`)).toBeNull();
  });
});

describe('a link made', () => {
  it('asks for nothing, and refuses an expiry already past', () => {
    expect(shareLinkCreateSchema.parse({})).toEqual({ password: null, expiresAt: null });
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString();
    expect(shareLinkCreateSchema.safeParse({ expiresAt: tomorrow }).success).toBe(true);
    const yesterday = new Date(Date.now() - 86_400_000).toISOString();
    expect(shareLinkCreateSchema.safeParse({ expiresAt: yesterday }).success).toBe(false);
  });
});
