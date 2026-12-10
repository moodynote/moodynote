import type { BoardId, UserId } from '@moodynote/shared-types';
import { describe, expect, it } from 'vitest';
import { matching, resolveMention, type MentionDirectory } from './directory';

const ADA = '01a03f32-0000-7000-8000-0000000000a1';
const GONE = '01a03f32-0000-7000-8000-0000000000a2';
const MOODS = '01a03f32-0000-7000-8000-0000000000b1';

const directory = (overrides: Partial<MentionDirectory> = {}): MentionDirectory => ({
  people: new Map([
    [ADA, { id: ADA as UserId, name: 'Ada Lovelace', avatarUrl: null, role: 'editor' }],
  ]),
  places: new Map([
    [MOODS, { id: MOODS as BoardId, title: 'Moodboard', icon: null, iconColor: null }],
  ]),
  isLoaded: { '@': true, '#': true },
  me: null,
  openBoard: () => undefined,
  refreshPeople: () => undefined,
  lastNames: { people: {}, places: {} },
  requestLastKnownName: () => undefined,
  ...overrides,
});

describe('what a picker offers', () => {
  const names = ['Bo Ada', 'Ada Lovelace', 'Élodie', 'Nadia', 'Grace'];

  it('puts a name that starts with the words first, then a word that does, then any', () => {
    expect(matching(names, (name) => name, 'ad')).toEqual(['Ada Lovelace', 'Bo Ada', 'Nadia']);
  });

  it('ignores case and accents, offers everything for nothing typed, and stops at the limit', () => {
    expect(matching(names, (name) => name, 'ELO')).toEqual(['Élodie']);
    expect(matching(names, (name) => name, '', 3)).toEqual(['Bo Ada', 'Ada Lovelace', 'Élodie']);
    expect(matching(names, (name) => name, 'zz')).toEqual([]);
  });
});

describe('what a mention reads as', () => {
  it('is the name it points at now', () => {
    expect(resolveMention(directory(), '@', ADA, 'Ada')).toMatchObject({
      name: 'Ada Lovelace',
      gone: false,
    });
    expect(resolveMention(directory(), '#', MOODS, 'Moods').name).toBe('Moodboard');
  });

  it('is gone once the lists are in and nothing answers, under its last name once known', () => {
    expect(resolveMention(directory(), '@', GONE, 'Eve')).toMatchObject({
      name: 'Eve',
      gone: true,
    });
    const asked = directory({ lastNames: { people: { [GONE]: 'Eve Smith' }, places: {} } });
    expect(resolveMention(asked, '@', GONE, 'Eve')).toMatchObject({
      name: 'Eve Smith',
      gone: true,
    });
  });

  it('is not gone while its list has not arrived', () => {
    const waiting = directory({ isLoaded: { '@': false, '#': true }, people: new Map() });
    expect(resolveMention(waiting, '@', ADA, 'Ada')).toMatchObject({ name: 'Ada', gone: false });
  });
});
