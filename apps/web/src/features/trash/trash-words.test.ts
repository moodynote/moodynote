import type { UserId } from '@moodynote/shared-types';
import { beforeAll, describe, expect, it } from 'vitest';
import { i18next, initI18n } from '../../i18n';
import { daysLeft, trashWords, type Trashed } from './trash-words';

const ADA = '00000000-0000-4000-8000-0000000000a1' as UserId;
const INES = '00000000-0000-4000-8000-0000000000a2' as UserId;

const now = new Date(2026, 11, 9, 15);
const DAY_MS = 24 * 60 * 60_000;

const thing = (overrides: Partial<Trashed>): Trashed => ({
  deletedBy: { id: INES, name: 'Ines' },
  deletedAt: new Date(2026, 11, 9, 9).toISOString(),
  goesAt: new Date(now.getTime() + 30 * DAY_MS).toISOString(),
  ...overrides,
});

describe('what a row of the trash says', () => {
  beforeAll(() => initI18n());

  const words = () => trashWords({ t: i18next.t, language: 'en', selfId: ADA, now });

  it('names who deleted the thing, and the day as the reader would call it', () => {
    expect(words().deleted(thing({}))).toBe('Ines, today');
    expect(words().deleted(thing({ deletedAt: new Date(2026, 11, 8, 23).toISOString() }))).toBe(
      'Ines, yesterday',
    );
    expect(words().deleted(thing({ deletedAt: new Date(2026, 11, 3, 12).toISOString() }))).toBe(
      'Ines, Dec 3',
    );
  });

  it("says You where the name would be the reader's own", () => {
    expect(words().deleted(thing({ deletedBy: { id: ADA, name: 'Ada' } }))).toBe('You, today');
  });

  it('says the day alone, with its capital, where nobody is named', () => {
    expect(words().deleted(thing({ deletedBy: null }))).toBe('Today');
    expect(
      words().deleted(
        thing({ deletedBy: null, deletedAt: new Date(2026, 10, 14, 12).toISOString() }),
      ),
    ).toBe('Nov 14');
  });

  it('adds the year to a day of another one', () => {
    expect(words().deleted(thing({ deletedAt: new Date(2025, 11, 28, 12).toISOString() }))).toBe(
      'Ines, Dec 28, 2025',
    );
  });

  it('counts the days left, a part of a day as a whole one', () => {
    expect(words().goes(thing({}))).toEqual({ text: 'in 30 days', isSoon: false });
    expect(
      words().goes(thing({ goesAt: new Date(now.getTime() + 60 * 60_000).toISOString() })),
    ).toEqual({ text: 'in 1 day', isSoon: true });
  });

  it('writes the last week in red, and not the day before it', () => {
    const at = (days: number) =>
      words().goes(thing({ goesAt: new Date(now.getTime() + days * DAY_MS).toISOString() }));
    expect(at(8)).toEqual({ text: 'in 8 days', isSoon: false });
    expect(at(7)).toEqual({ text: 'in 7 days', isSoon: true });
  });

  it('says a thing past its time goes within the hour', () => {
    expect(words().goes(thing({ goesAt: new Date(now.getTime() - 60_000).toISOString() }))).toEqual(
      { text: 'within the hour', isSoon: true },
    );
    expect(daysLeft(now.toISOString(), now)).toBe(0);
  });
});
