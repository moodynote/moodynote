import { describe, expect, it } from 'vitest';
import { matchCommands, type Command } from './commands';
import { KEYS, keyCaps, keysText } from './keys';

const command = (id: string, label: string, keywords?: string): Command => ({
  id,
  group: 'view',
  label,
  keywords,
  run: () => undefined,
});

const COMMANDS = [
  command('zoom-in', 'Zoom in'),
  command('zoom-reset', 'Back to 100%', 'zoom reset'),
  command('add-image', 'Add image', 'picture photo video upload'),
  command('add-note', 'Add note'),
];

const ids = (query: string) => matchCommands(COMMANDS, query).map((found) => found.id);

describe('matchCommands', () => {
  it('finds every command when nothing is typed', () => {
    expect(ids('')).toEqual(['zoom-in', 'zoom-reset', 'add-image', 'add-note']);
    expect(ids('  ')).toEqual(['zoom-in', 'zoom-reset', 'add-image', 'add-note']);
  });

  it('takes each word typed as the start of a word of the name or of the other words', () => {
    expect(ids('zo')).toEqual(['zoom-in', 'zoom-reset']);
    expect(ids('100')).toEqual(['zoom-reset']);
    expect(ids('vid')).toEqual(['add-image']);
    expect(ids('oom')).toEqual([]);
  });

  it('needs every word typed, in any order and case', () => {
    expect(ids('add im')).toEqual(['add-image']);
    expect(ids('NOTE add')).toEqual(['add-note']);
    expect(ids('add zoom')).toEqual([]);
  });

  it('keeps the order the commands were offered in', () => {
    expect(ids('a')).toEqual(['add-image', 'add-note']);
  });
});

describe('keys', () => {
  it('says the modifiers as each system prints them', () => {
    expect(keyCaps(KEYS.redo, false)).toEqual(['Ctrl', 'Shift', 'Z']);
    expect(keyCaps(KEYS.redo, true)).toEqual(['⌘', '⇧', 'Z']);
    expect(keyCaps(KEYS.noteToward, false)).toEqual(['Ctrl', '←↑↓→']);
  });

  it('writes a combination inside a sentence the way each system does', () => {
    expect(keysText(KEYS.palette, false)).toBe('Ctrl+K');
    expect(keysText(KEYS.palette, true)).toBe('⌘K');
  });
});
