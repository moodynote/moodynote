import { describe, expect, it } from 'vitest';
import { letteringOf, wordFrame } from './stamp-letters';

describe('letteringOf', () => {
  it('draws every letter and digit, whatever the case', () => {
    expect(letteringOf('abcdefghijklmnopqrstuvwxyz0123456789')?.letters).toHaveLength(36);
    expect(letteringOf('final')).toEqual(letteringOf('FINAL'));
  });

  it('sets an accent over the letter it belongs to', () => {
    const lettering = letteringOf('però');
    expect(lettering?.letters).toHaveLength(4);
    expect(lettering?.accents).toHaveLength(1);
    expect(lettering?.accents[0]?.x).toBeGreaterThan(lettering?.letters[3]?.x ?? Infinity);
  });

  it('leaves room for a space', () => {
    expect(letteringOf('a b')?.width).toBeGreaterThan(letteringOf('ab')?.width ?? Infinity);
    expect(letteringOf('a b')?.letters).toHaveLength(2);
  });

  it('gives up on a text it cannot draw whole', () => {
    expect(letteringOf('готово')).toBeNull();
    expect(letteringOf('ok 🔥')).toBeNull();
  });
});

describe('wordFrame', () => {
  it('is never narrower than it is tall', () => {
    const frame = wordFrame('I');
    expect(frame.width).toBe(frame.height);
  });

  it('makes room for a word it cannot draw', () => {
    expect(wordFrame('готово').width).toBeGreaterThan(wordFrame('го').width);
  });

  it('lowers the capitals under an accent', () => {
    expect(wordFrame('però').capHeight).toBeLessThan(wordFrame('pero').capHeight);
  });
});
