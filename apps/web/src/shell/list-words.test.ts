import { beforeAll, describe, expect, it } from 'vitest';
import { i18next, initI18n } from '../i18n';
import { listWords } from './list-words';

const now = new Date(2026, 11, 9, 15);
const localDate = (...dateParts: [number, number, number, number, number?]): Date =>
  new Date(...dateParts);

describe('the words a list says a moment in', () => {
  beforeAll(() => initI18n());

  const words = () => listWords({ t: i18next.t, language: 'en', selfId: 'ada', now });

  it('calls a day as the reader would, with its capital where it starts the cell', () => {
    expect(words().day(localDate(2026, 11, 9, 9))).toBe('Today');
    expect(words().day(localDate(2026, 11, 9, 9), false)).toBe('today');
    expect(words().day(localDate(2026, 11, 8, 23))).toBe('Yesterday');
    expect(words().day(localDate(2026, 11, 3, 12))).toBe('Dec 3');
  });

  it('adds the year to a day of another one, a coming one too', () => {
    expect(words().day(localDate(2025, 11, 28, 12))).toBe('Dec 28, 2025');
    expect(words().day(localDate(2027, 0, 8, 12))).toBe('Jan 8, 2027');
  });

  it("names who did it before the day, You where the name would be the reader's own", () => {
    const createdAt = localDate(2026, 11, 3, 12).toISOString();
    expect(words().by({ id: 'ines', name: 'Ines' }, createdAt)).toBe('Ines, Dec 3');
    expect(words().by({ id: 'ada', name: 'Ada' }, createdAt)).toBe('You, Dec 3');
    expect(words().by(null, createdAt)).toBe('Dec 3');
  });

  it('says the time after the day', () => {
    expect(words().at(localDate(2026, 11, 9, 10, 12))).toMatch(/^Today, 10:12\sAM$/);
    expect(words().at(localDate(2026, 11, 9, 10, 12), false)).toMatch(/^today, 10:12\sAM$/);
    expect(words().at(localDate(2026, 11, 3, 16, 5))).toMatch(/^Dec 3, 4:05\sPM$/);
  });
});
