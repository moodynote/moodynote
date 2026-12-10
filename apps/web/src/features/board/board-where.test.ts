import { describe, expect, it } from 'vitest';
import { formatBoardLocation } from './board-where';

describe('formatBoardLocation', () => {
  it('says the workspace alone for a board on its canvas', () => {
    expect(formatBoardLocation('Smoke', [])).toBe('Smoke');
  });

  it('says the boards above, the nearest last', () => {
    expect(formatBoardLocation('Smoke', ['Moodboards', 'Research'])).toBe(
      'Smoke / Moodboards / Research',
    );
  });

  it('keeps only the nearest past two, after a gap', () => {
    expect(formatBoardLocation('Smoke', ['Moodboards', 'Spring', 'Week 12'])).toBe(
      'Smoke / … / Week 12',
    );
  });
});
