import { describe, expect, it } from 'vitest';
import { dayNamed } from './days';

describe('dayNamed', () => {
  const now = new Date(2026, 11, 1, 0, 30);

  it('calls a moment of the same day today, however early', () => {
    expect(dayNamed(new Date(2026, 11, 1, 0, 0), now)).toBe('today');
    expect(dayNamed(new Date(2026, 11, 1, 23, 59), now)).toBe('today');
  });

  it('calls the day before yesterday, across the end of a month', () => {
    expect(dayNamed(new Date(2026, 10, 30, 23, 59), now)).toBe('yesterday');
  });

  it('answers the moment itself for any other day', () => {
    const before = new Date(2026, 10, 29, 12);
    expect(dayNamed(before, now)).toBe(before);
  });
});
