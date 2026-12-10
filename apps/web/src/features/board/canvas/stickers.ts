import { asDataMap, createElement, ELEMENT_FIELD } from '@moodynote/board-doc';
import type { ElementId } from '@moodynote/shared-types';
import type * as Y from 'yjs';
import type { CanvasElement } from './elements';
import type { Point } from './geometry';

export const STICKER_SIZE = 72;

export const STICKER_SET = [
  ...['👍', '👎', '❤️', '⭐', '🔥', '💯', '🎉', '👀'],
  ...['✅', '❌', '❓', '❗', '⚠️', '📌', '💡', '🎯'],
  ...['😀', '😂', '😍', '🤔', '😮', '😢', '😡', '😴'],
  ...['🎨', '🎮', '🎬', '🎵', '✨', '🚀', '🏆', '💎'],
] as const;

export const DEFAULT_STICKER: string = STICKER_SET[0];

export const EMOJI_FONT = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';

// The schema's limit, in UTF-16 code units.
const STICKER_MAX_LENGTH = 16;

// The keycap mark makes 1️⃣ an emoji while a plain 1 stays a digit.
const EMOJI_PATTERN = /\p{Extended_Pictographic}|\p{Regional_Indicator}|⃣/u;

export const firstEmoji = (text: string): string | null => {
  const firstGrapheme = new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    .segment(text.trim())
    [Symbol.iterator]()
    .next().value?.segment;
  if (firstGrapheme === undefined || !EMOJI_PATTERN.test(firstGrapheme)) return null;
  return firstGrapheme.length <= STICKER_MAX_LENGTH ? firstGrapheme : null;
};

export const addSticker = (
  doc: Y.Doc,
  position: Point,
  emoji: string,
  parentId: ElementId | null = null,
): ElementId =>
  createElement(doc, {
    type: 'sticker',
    x: Math.round(position.x),
    y: Math.round(position.y),
    width: STICKER_SIZE,
    height: STICKER_SIZE,
    parentId,
    data: { emoji },
  });

export const stickerEmoji = (element: CanvasElement): string | null => {
  const emoji = asDataMap(element.node.get(ELEMENT_FIELD.data))?.get('emoji');
  return typeof emoji === 'string' && emoji !== '' ? emoji : null;
};

const STORAGE_KEY = 'moodynote.recent-stickers';

export const RECENT_STICKER_LIMIT = 8;

export const withRecentSticker = (list: readonly string[], emoji: string): string[] =>
  [emoji, ...list.filter((entry) => entry !== emoji)].slice(0, RECENT_STICKER_LIMIT);

export const loadRecentStickers = (): string[] => {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(parsed)
      ? parsed
          .filter(
            (entry): entry is string => typeof entry === 'string' && firstEmoji(entry) === entry,
          )
          .slice(0, RECENT_STICKER_LIMIT)
      : [];
  } catch {
    return [];
  }
};

export const rememberSticker = (emoji: string): string[] => {
  const next = withRecentSticker(loadRecentStickers(), emoji);
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage refused: the sticker is not remembered.
  }
  return next;
};
