import { describe, expect, it } from 'vitest';
import { iconForTitle } from './board-icon';
import type { IconComponent } from './canvas/icon-set';

const unrenderedIcon = (() => null) as unknown as IconComponent;
const buildIconSet = (...names: string[]): Map<string, IconComponent> =>
  new Map(names.map((name) => [name, unrenderedIcon]));

const LUCIDE_SAMPLE = buildIconSet(
  'User',
  'Users',
  'UserRoundSearch',
  'Palette',
  'Map',
  'MapPin',
  'Music',
  'BookOpen',
  'Lightbulb',
  'Camera',
  'Table',
  'Skull',
);

describe('iconForTitle', () => {
  it('answers a synonym before a name: boards are not called what icons are', () => {
    expect(iconForTitle('Character design', LUCIDE_SAMPLE)).toBe('User');
    expect(iconForTitle('Level brainstorm', LUCIDE_SAMPLE)).toBe('Map');
    expect(iconForTitle('Audio references', LUCIDE_SAMPLE)).toBe('Music');
  });

  it('falls back to the icon names themselves, plainest name first', () => {
    expect(iconForTitle('User flows', LUCIDE_SAMPLE)).toBe('User');
    expect(iconForTitle('Skull studies', LUCIDE_SAMPLE)).toBe('Skull');
  });

  it('reads a plural as its singular', () => {
    expect(iconForTitle('Cameras', LUCIDE_SAMPLE)).toBe('Camera');
  });

  it('skips words too common to mean anything', () => {
    expect(iconForTitle('The big board', LUCIDE_SAMPLE)).toBeNull();
  });

  it('says nothing when no word does', () => {
    expect(iconForTitle('Untitled', LUCIDE_SAMPLE)).toBeNull();
    expect(iconForTitle('', LUCIDE_SAMPLE)).toBeNull();
  });

  it('never trusts a synonym the set does not carry', () => {
    expect(iconForTitle('Design docs', buildIconSet('User'))).toBeNull();
  });
});
