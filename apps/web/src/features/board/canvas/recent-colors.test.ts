import { describe, expect, it } from 'vitest';
import { RECENT_LIMIT, withRecent } from './recent-colors';

describe('withRecent', () => {
  it('puts the newest first and drops an older copy of it, whatever its case', () => {
    expect(withRecent(['#111111', '#222222'], '#333333')).toEqual([
      '#333333',
      '#111111',
      '#222222',
    ]);
    expect(withRecent(['#111111', '#222222'], '#222222')).toEqual(['#222222', '#111111']);
    expect(withRecent(['#abcdef'], '#ABCDEF')).toEqual(['#abcdef']);
  });

  it('holds the cap by letting the oldest go', () => {
    const full = Array.from({ length: RECENT_LIMIT }, (_, i) => `#00000${i}`);
    const grown = withRecent(full, '#ffffff');
    expect(grown).toHaveLength(RECENT_LIMIT);
    expect(grown[0]).toBe('#ffffff');
    expect(grown).not.toContain(full[RECENT_LIMIT - 1]);
  });
});
