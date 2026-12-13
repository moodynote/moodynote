import { asDataMap, createElement, ELEMENT_FIELD } from '@moodynote/board-doc';
import {
  STAMP_MARKS,
  STAMP_WORD_MAX_LENGTH,
  newElementId,
  stickerDataSchema,
  type ElementDataFor,
  type ElementId,
  type StampMark,
} from '@moodynote/shared-types';
import { INK_PALETTE } from '@moodynote/ui';
import type * as Y from 'yjs';
import type { CanvasElement } from './elements';
import type { Point } from './geometry';
import type { Size } from './sizing';
import { wordFrame } from './stamp-letters';

export type Sticker = ElementDataFor<'sticker'>;
export type Stamp = Exclude<Sticker, { emoji: string }>;

export const STAMP_TILES = [...STAMP_MARKS, 'date'] as const;
export type StampTile = (typeof STAMP_TILES)[number];

export const EMOJI_FONT = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';

export const STAMP_SIZE = 72;
const WORD_STAMP_HEIGHT = 44;

export const stampSize = (stamp: Stamp): Size => {
  if (!('word' in stamp)) return { width: STAMP_SIZE, height: STAMP_SIZE };
  const frame = wordFrame(stamp.word);
  return {
    width: Math.round((WORD_STAMP_HEIGHT * frame.width) / frame.height),
    height: WORD_STAMP_HEIGHT,
  };
};

export const addStamp = (
  doc: Y.Doc,
  position: Point,
  stamp: Stamp,
  id: ElementId = newElementId(),
): ElementId =>
  createElement(doc, {
    id,
    type: 'sticker',
    x: Math.round(position.x),
    y: Math.round(position.y),
    ...stampSize(stamp),
    data: stamp,
  });

export const readSticker = (element: CanvasElement): Sticker | null => {
  if (element.type !== 'sticker') return null;
  const data = asDataMap(element.node.get(ELEMENT_FIELD.data));
  if (data === null) return null;
  return stickerDataSchema.safeParse(Object.fromEntries(data.entries())).data ?? null;
};

export const stampedWord = (element: CanvasElement): string | null => {
  const sticker = readSticker(element);
  return sticker !== null && 'word' in sticker ? sticker.word : null;
};

export const stampInk = (element: CanvasElement): string | null => {
  const sticker = readSticker(element);
  return sticker !== null && 'color' in sticker ? sticker.color : null;
};

const inkNamed = (name: (typeof INK_PALETTE)[number]['name']): string =>
  INK_PALETTE.find((entry) => entry.name === name)?.hex ?? INK_PALETTE[0].hex;

const FIRST_INKS: Record<StampMark | 'date' | 'word', string> = {
  yes: inkNamed('green'),
  no: inkNamed('red'),
  maybe: inkNamed('purple'),
  love: inkNamed('pink'),
  more: inkNamed('green'),
  less: inkNamed('orange'),
  question: inkNamed('blue'),
  important: inkNamed('red'),
  idea: inkNamed('orange'),
  change: inkNamed('blue'),
  look: inkNamed('ink'),
  here: inkNamed('blue'),
  top_pick: inkNamed('orange'),
  one: inkNamed('ink'),
  two: inkNamed('ink'),
  three: inkNamed('ink'),
  on_hold: inkNamed('purple'),
  date: inkNamed('ink'),
  word: inkNamed('red'),
};

/** The stamp in hand, the word it would press, and the inks changed from the first ones. */
export type StampPad = {
  held: StampTile | 'word';
  word: string;
  inks: Partial<Record<StampTile | 'word', string>>;
};

export const FIRST_STAMP_PAD: StampPad = { held: 'yes', word: '', inks: {} };

export const inkFor = (pad: StampPad, held: StampTile | 'word'): string =>
  pad.inks[held] ?? FIRST_INKS[held];

export const withInk = (pad: StampPad, hex: string): StampPad => ({
  ...pad,
  inks: { ...pad.inks, [pad.held]: hex },
});

export const withWord = (pad: StampPad, typed: string): StampPad => {
  const word = typed.slice(0, STAMP_WORD_MAX_LENGTH);
  return { ...pad, word, held: word.trim() === '' ? FIRST_STAMP_PAD.held : 'word' };
};

const dayOf = (now: Date): string =>
  [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map((part) => String(part).padStart(2, '0'))
    .join('-');

export const stampOf = (pad: StampPad, held: StampTile | 'word', now: Date): Stamp => {
  const color = inkFor(pad, held);
  if (held === 'word') return { word: pad.word.trim(), color };
  return held === 'date' ? { date: dayOf(now), color } : { mark: held, color };
};

const STORAGE_KEY = 'moodynote.stamp-pad';

const isHex = (value: unknown): value is string =>
  typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

export const readStampPad = (stored: unknown): StampPad => {
  if (typeof stored !== 'object' || stored === null) return FIRST_STAMP_PAD;
  const { held, word, inks } = stored as Record<string, unknown>;
  const keptWord = typeof word === 'string' ? word.slice(0, STAMP_WORD_MAX_LENGTH) : '';
  const tiles: readonly string[] = STAMP_TILES;
  const isHeldKept =
    typeof held === 'string' && (held === 'word' ? keptWord.trim() !== '' : tiles.includes(held));
  return {
    held: isHeldKept ? (held as StampPad['held']) : FIRST_STAMP_PAD.held,
    word: keptWord,
    inks: Object.fromEntries(
      Object.entries(typeof inks === 'object' && inks !== null ? inks : {}).filter(
        ([name, hex]) => (name === 'word' || tiles.includes(name)) && isHex(hex),
      ),
    ),
  };
};

export const loadStampPad = (): StampPad => {
  try {
    return readStampPad(JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null'));
  } catch {
    return FIRST_STAMP_PAD;
  }
};

export const saveStampPad = (pad: StampPad): void => {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(pad));
  } catch {
    // Storage refused: the pad is not remembered.
  }
};
