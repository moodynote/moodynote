import { describe, expect, it } from 'vitest';
import { PLACE_KEYS, TOOL_KEYS } from './tool-tile';

describe('the keys of the toolbar', () => {
  it('are one letter each, and no two the same', () => {
    const letters = [...Object.values(PLACE_KEYS), ...Object.values(TOOL_KEYS)];

    expect(letters.every((letter) => /^[a-z]$/.test(letter))).toBe(true);
    expect(new Set(letters).size).toBe(letters.length);
  });
});
