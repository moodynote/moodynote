import { describe, expect, it } from 'vitest';
import { resolvePalette } from './palette';

describe('the palette a page wears', () => {
  it('is the one the person chose, whatever the system asks', () => {
    expect(resolvePalette('sage', false)).toBe('sage');
    expect(resolvePalette('paper', true)).toBe('paper');
  });

  it('is Graphite for whoever has not chosen', () => {
    expect(resolvePalette(null, false)).toBe('graphite');
  });

  it('is High contrast for whoever has not chosen and whose system asks for more contrast', () => {
    expect(resolvePalette(null, true)).toBe('contrast');
  });
});
