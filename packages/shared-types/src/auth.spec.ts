import { describe, expect, it } from 'vitest';
import { currentUserSchema, HAND_COLORS, leastWornHandColor, profileUpdateSchema } from './auth.js';

const USER = {
  id: '22222222-2222-4222-8222-222222222222',
  email: 'anna@example.com',
  displayName: 'Anna',
  firstName: null,
  lastName: null,
  avatarUrl: null,
  globalRole: 'member',
  hasPassword: true,
  createdAt: '2026-10-20T00:00:00.000Z',
};

describe('the colour a hand asks for', () => {
  it('is twelve colours, none of them twice', () => {
    expect(HAND_COLORS).toHaveLength(12);
    expect(new Set(HAND_COLORS.map((color) => color.name)).size).toBe(12);
    expect(new Set(HAND_COLORS.map((color) => color.hex)).size).toBe(12);
  });

  it('is read back as it was chosen', () => {
    expect(currentUserSchema.parse({ ...USER, handColor: 'sky' }).handColor).toBe('sky');
  });

  it('is no choice at all when the server says nothing, or names a colour no longer offered', () => {
    expect(currentUserSchema.parse(USER).handColor).toBeNull();
    expect(currentUserSchema.parse({ ...USER, handColor: 'chartreuse' }).handColor).toBeNull();
  });

  it('is only ever written as one of the twelve, and never taken away', () => {
    expect(profileUpdateSchema.safeParse({ handColor: 'bronze' }).success).toBe(true);
    expect(profileUpdateSchema.safeParse({ handColor: null }).success).toBe(false);
    expect(profileUpdateSchema.safeParse({ handColor: 'chartreuse' }).success).toBe(false);
    expect(profileUpdateSchema.safeParse({ handColor: '#c8402f' }).success).toBe(false);
  });
});

describe('the palette a person chooses', () => {
  it('is read back as it was chosen, and is no choice for a name no longer offered', () => {
    expect(currentUserSchema.parse({ ...USER, palette: 'slate' }).palette).toBe('slate');
    expect(currentUserSchema.parse(USER).palette).toBeNull();
    expect(currentUserSchema.parse({ ...USER, palette: 'classic' }).palette).toBeNull();
  });

  it('is written as one of the six, or taken back to the default', () => {
    expect(profileUpdateSchema.safeParse({ palette: 'contrast' }).success).toBe(true);
    expect(profileUpdateSchema.safeParse({ palette: null }).success).toBe(true);
    expect(profileUpdateSchema.safeParse({ palette: 'classic' }).success).toBe(false);
  });
});

describe('the colour a new account starts with', () => {
  it('is the first of the twelve on an instance with nobody on it', () => {
    expect(leastWornHandColor(new Map())).toBe('red');
  });

  it('is whichever the fewest accounts wear, so twelve people start with twelve colours', () => {
    const worn = new Map<string, number>();
    for (let account = 0; account < 12; account += 1) {
      const color = leastWornHandColor(worn);
      worn.set(color, (worn.get(color) ?? 0) + 1);
    }
    expect(worn.size).toBe(12);
    expect(leastWornHandColor(worn)).toBe('red');
  });

  it('goes to the colour nobody has, wherever it is in the list', () => {
    const worn = new Map(HAND_COLORS.map((entry) => [entry.name as string, 2]));
    worn.set('sky', 1);
    worn.set('chartreuse', 0);

    expect(leastWornHandColor(worn)).toBe('sky');
  });
});
