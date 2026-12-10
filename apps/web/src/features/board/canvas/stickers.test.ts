import { createBoardDoc, project } from '@moodynote/board-doc';
import type { BoardId } from '@moodynote/shared-types';
import { describe, expect, it } from 'vitest';
import { readElements } from './elements';
import {
  RECENT_STICKER_LIMIT,
  STICKER_SET,
  STICKER_SIZE,
  addSticker,
  firstEmoji,
  stickerEmoji,
  withRecentSticker,
} from './stickers';

const BOARD = '11111111-1111-4111-8111-111111111111' as BoardId;

describe('firstEmoji', () => {
  it('takes one emoji whole, however many code points it is made of', () => {
    expect(firstEmoji('🦊')).toBe('🦊');
    expect(firstEmoji('❤️')).toBe('❤️');
    expect(firstEmoji('🇮🇹')).toBe('🇮🇹');
    expect(firstEmoji('1️⃣')).toBe('1️⃣');
    expect(firstEmoji('👩‍🎨')).toBe('👩‍🎨');
    expect(firstEmoji('👍🏽')).toBe('👍🏽');
  });

  it('keeps the first of several, and ignores the space around it', () => {
    expect(firstEmoji('  🔥🎉 ')).toBe('🔥');
  });

  it('refuses what does not start with an emoji', () => {
    expect(firstEmoji('')).toBeNull();
    expect(firstEmoji('a🔥')).toBeNull();
    expect(firstEmoji('1')).toBeNull();
    expect(firstEmoji('#')).toBeNull();
  });

  it('refuses one longer than a sticker may hold', () => {
    expect(firstEmoji('👨🏻‍👩🏻‍👧🏻‍👦🏻')).toBeNull();
  });

  it('accepts every sticker the panel offers', () => {
    for (const emoji of STICKER_SET) expect(firstEmoji(emoji)).toBe(emoji);
  });
});

describe('a sticker stamped on the board', () => {
  it('is the emoji at its size, and projects', () => {
    const doc = createBoardDoc(BOARD);
    addSticker(doc, { x: 10.4, y: 20.6 }, '🔥');

    const [sticker] = readElements(doc);
    expect(sticker).toMatchObject({
      type: 'sticker',
      x: 10,
      y: 21,
      width: STICKER_SIZE,
      height: STICKER_SIZE,
    });
    if (sticker === undefined) throw new Error('the sticker is not on the board');
    expect(stickerEmoji(sticker)).toBe('🔥');

    const { elements, rejected } = project(doc);
    expect(rejected).toEqual([]);
    expect(elements[0]).toMatchObject({ type: 'sticker', data: { emoji: '🔥' }, searchText: '🔥' });
  });
});

describe('withRecentSticker', () => {
  it('puts the newest first, once, and lets the oldest go past the cap', () => {
    expect(withRecentSticker(['🔥', '👍'], '👍')).toEqual(['👍', '🔥']);

    const full = STICKER_SET.slice(0, RECENT_STICKER_LIMIT);
    const grown = withRecentSticker(full, '🦊');
    expect(grown).toHaveLength(RECENT_STICKER_LIMIT);
    expect(grown[0]).toBe('🦊');
    expect(grown).not.toContain(full[RECENT_STICKER_LIMIT - 1]);
  });
});
