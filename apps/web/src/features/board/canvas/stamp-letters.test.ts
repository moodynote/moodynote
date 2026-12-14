import { describe, expect, it } from 'vitest';
import { caretAt, caretIndexAt, letteringOf, wordFrame } from './stamp-letters';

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

describe('the caret', () => {
  it('moves on with every letter, accent and space, inside the frame', () => {
    for (const word of ['Top pick', 'però', 'готово']) {
      const stops = Array.from({ length: word.length + 1 }, (_, index) => caretAt(word, index));
      expect(stops).toEqual([...new Set(stops)].sort((a, b) => a - b));
      expect(stops[0]).toBeGreaterThan(0);
      expect(stops.at(-1)).toBeLessThan(wordFrame(word).width);
    }
  });

  it('is found again from where it stands', () => {
    const word = 'Top pick';
    for (let index = 0; index <= word.length; index += 1) {
      expect(caretIndexAt(word, caretAt(word, index))).toBe(index);
    }
    expect(caretIndexAt(word, -100)).toBe(0);
    expect(caretIndexAt(word, 10_000)).toBe(word.length);
  });

  it('never stands in the middle of a letter written with two codes', () => {
    expect(caretIndexAt('🔥', caretAt('🔥', 2))).toBe(2);
    expect(caretIndexAt('🔥', caretAt('🔥', 1))).toBe(2);
  });
});
