import { describe, expect, it } from 'vitest';
import en from '../../../i18n/locales/en.json';
import { ICON_GROUPS, ICON_GROUP_KEYS, groupOf, wordsOf } from './icon-groups';
import { loadIcons } from './icon-set';

describe('icon groups', () => {
  it('places a name by its first word, or by what a frame holds', () => {
    expect(groupOf('ArrowUpRight')).toBe('arrows');
    expect(groupOf('FileText')).toBe('work');
    expect(groupOf('CirclePlay')).toBe('media');
    expect(groupOf('BadgeDollarSign')).toBe('work');
    expect(groupOf('Circle')).toBe('shapes');
    expect(groupOf('CircleDashed')).toBe('shapes');
    expect(wordsOf('Gamepad2')).toEqual(['gamepad', '2']);
  });

  it('gives a word to one group only, and every group a name', () => {
    const words = ICON_GROUPS.flatMap((group) => group.words);
    expect(new Set(words).size).toBe(words.length);
    for (const key of ICON_GROUP_KEYS) expect(en.icon.groups[key]).toBeTruthy();
  });

  it('leaves almost nothing of the set under Other', async () => {
    const names = [...(await loadIcons()).keys()];
    const other = names.filter((name) => groupOf(name) === 'other');
    expect(names.length).toBeGreaterThan(1000);
    expect(other.length).toBeLessThan(10);
  });
});
