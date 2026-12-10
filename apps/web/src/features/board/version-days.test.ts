import type { BoardVersion, BoardVersionId } from '@moodynote/shared-types';
import { describe, expect, it } from 'vitest';
import { versionDays } from './version-days';

const automaticVersionAt = (
  year: number,
  month: number,
  day: number,
  hour: number,
): BoardVersion => ({
  id: `${String(day)}-${String(hour)}` as BoardVersionId,
  label: null,
  manual: false,
  elementCount: 1,
  createdAt: new Date(year, month - 1, day, hour).toISOString(),
  createdBy: null,
});

describe('versionDays', () => {
  const now = new Date(2026, 10, 24, 9);

  it('puts versions under today, yesterday and the days before, keeping their order', () => {
    const days = versionDays(
      [
        automaticVersionAt(2026, 11, 24, 8),
        automaticVersionAt(2026, 11, 24, 0),
        automaticVersionAt(2026, 11, 23, 23),
        automaticVersionAt(2026, 11, 20, 15),
        automaticVersionAt(2026, 11, 20, 10),
      ],
      now,
    );

    expect(days.map((day) => day.when)).toEqual(['today', 'yesterday', new Date(2026, 10, 20, 15)]);
    expect(days.map((day) => day.versions.map((version) => version.id))).toEqual([
      ['24-8', '24-0'],
      ['23-23'],
      ['20-15', '20-10'],
    ]);
  });

  it('knows yesterday across the turn of a month', () => {
    const days = versionDays([automaticVersionAt(2026, 11, 30, 12)], new Date(2026, 11, 1, 9));

    expect(days.map((day) => day.when)).toEqual(['yesterday']);
  });

  it('has no days without versions', () => {
    expect(versionDays([], now)).toEqual([]);
  });
});
