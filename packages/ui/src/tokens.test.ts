import { describe, expect, it } from 'vitest';
import { DEFAULT_NOTE_COLOR, NOTE_PALETTE, paperBackground, paperColor } from './tokens';

const LEGACY_PRESET_COLORS = {
  white: '#fcfaf6',
  yellow: '#f8e186',
  orange: '#f8c695',
  red: '#fab5aa',
  purple: '#d3c2f5',
  blue: '#a6d7f7',
  green: '#afecb7',
  grey: '#e5e3dd',
} as const;

describe('a stored paper colour', () => {
  it('in one of the eight as they were, is the same one today', () => {
    for (const entry of NOTE_PALETTE) {
      expect(paperColor(LEGACY_PRESET_COLORS[entry.name])).toBe(entry.hex);
    }
    expect(paperColor(LEGACY_PRESET_COLORS.yellow.toUpperCase())).toBe(NOTE_PALETTE[1].hex);
  });

  it('of today, or one picked by hand, is itself', () => {
    for (const entry of NOTE_PALETTE) expect(paperColor(entry.hex)).toBe(entry.hex);
    expect(paperColor('#3366ff')).toBe('#3366ff');
  });

  it('is painted as the colour it stands for', () => {
    expect(paperBackground(LEGACY_PRESET_COLORS.blue)).toContain(NOTE_PALETTE[5].hex);
    expect(paperBackground(LEGACY_PRESET_COLORS.blue)).not.toContain(LEGACY_PRESET_COLORS.blue);
  });
});

describe('a new note', () => {
  it('is white', () => {
    expect(DEFAULT_NOTE_COLOR).toBe(NOTE_PALETTE[0].hex);
  });
});
