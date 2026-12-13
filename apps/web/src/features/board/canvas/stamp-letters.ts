export const CAP_HEIGHT = 24;
export const LETTER_STROKE = 4.4;

const LETTER_GAP = 3.2;
const SPACE_WIDTH = 5;

type Letter = { width: number; path: string };

// Centre lines, from the cap line at 0 to the baseline at CAP_HEIGHT.
const LETTERS: Record<string, Letter> = {
  A: { width: 14.8, path: 'M2.2 24V23L7.4 .8L12.6 23V24M3.8 17.2H11' },
  B: {
    width: 13.8,
    path: 'M2.2 11.4H6.6A4.6 4.6 0 0 0 6.6 2.2H2.2V21.8H6.4A5.2 5.2 0 0 0 6.4 11.4',
  },
  C: { width: 13.6, path: 'M11.4 8.2V6.8A4.6 4.6 0 0 0 2.2 6.8V17.2A4.6 4.6 0 0 0 11.4 17.2V15.8' },
  D: { width: 13.6, path: 'M2.2 2.2H6.8A4.6 4.6 0 0 1 11.4 6.8V17.2A4.6 4.6 0 0 1 6.8 21.8H2.2Z' },
  E: { width: 11.6, path: 'M11.6 2.2H2.2V21.8H11.6M2.2 11.8H10.4' },
  F: { width: 11.4, path: 'M11.4 2.2H2.2V24M2.2 12.2H10.2' },
  G: { width: 13.6, path: 'M11.4 8V6.8A4.6 4.6 0 0 0 2.2 6.8V17.2A4.6 4.6 0 0 0 11.4 17.2V13.4H7' },
  H: { width: 13.6, path: 'M2.2 0V24M11.4 0V24M2.2 11.8H11.4' },
  I: { width: 4.4, path: 'M2.2 0V24' },
  J: { width: 12.4, path: 'M10.2 0V17.8A4 4 0 0 1 2.2 17.8V16' },
  K: { width: 14, path: 'M2.2 0V24M11.4 0V1L3.4 13.4M6 9.8L11.6 23V24' },
  L: { width: 11.2, path: 'M2.2 0V21.8H11.2' },
  M: { width: 17.6, path: 'M2.2 24V0M15.4 24V0M3 0V1L8.8 15.4L14.6 1V0' },
  N: { width: 14.4, path: 'M2.2 24V0M12.2 24V0M3 0V1L11.4 23V24' },
  O: { width: 13.6, path: 'M2.2 6.8A4.6 4.6 0 0 1 11.4 6.8V17.2A4.6 4.6 0 0 1 2.2 17.2Z' },
  P: { width: 13.6, path: 'M2.2 24V2.2H6.2A5.2 5.2 0 0 1 6.2 12.6H2.2' },
  Q: {
    width: 14,
    path: 'M2.2 6.8A4.6 4.6 0 0 1 11.4 6.8V17.2A4.6 4.6 0 0 1 2.2 17.2ZM7.4 16.4L13 25',
  },
  R: { width: 13.8, path: 'M2.2 24V2.2H6.2A5.2 5.2 0 0 1 6.2 12.6H2.2M6.8 12.6L11.4 23V24' },
  S: {
    width: 13.4,
    path: 'M11 7.6V6.7A4.4 4.5 0 0 0 2.2 6.7C2.2 13.2 11.2 10.6 11.2 17.3A4.5 4.5 0 0 1 2.2 17.3V16.2',
  },
  T: { width: 12.4, path: 'M0 2.2H12.4M6.2 2.2V24' },
  U: { width: 13.6, path: 'M2.2 0V17.2A4.6 4.6 0 0 0 11.4 17.2V0' },
  V: { width: 14.4, path: 'M2.2 0V1L7.2 23.2L12.2 1V0' },
  W: { width: 20.4, path: 'M2.2 0V1L6.2 23.2L10.2 3L14.2 23.2L18.2 1V0' },
  X: { width: 14, path: 'M2.4 0V.8L11.6 23.2V24M11.6 0V.8L2.4 23.2V24' },
  Y: { width: 13.8, path: 'M2.2 0V.8L6.9 13.6L11.6 .8V0M6.9 12.6V24' },
  Z: { width: 12, path: 'M.6 2.2H9.6L2.4 21.8H11.6' },
  0: { width: 13.4, path: 'M2.2 6.7A4.5 4.5 0 0 1 11.2 6.7V17.3A4.5 4.5 0 0 1 2.2 17.3Z' },
  1: { width: 8, path: 'M5.8 24V0M5.8 2L.6 5.8' },
  2: { width: 13, path: 'M2.2 8V6.6A4.4 4.4 0 0 1 11 6.6C11 12.6 2.4 14.4 2.4 21.8H11.8' },
  3: { width: 14, path: 'M2.2 6.8A4.6 4.6 0 1 1 6.8 11.4H4.8M6.8 11.4A5.2 5.2 0 1 1 1.7 16.8' },
  4: { width: 14, path: 'M8.4 0V.8L2.4 17.4H13.8M10 11V24' },
  5: { width: 13.6, path: 'M11.4 2.2H2.6V10.8H6.2A5.5 5.5 0 0 1 6.2 21.8A4.6 4.6 0 0 1 1.9 17.4' },
  6: {
    width: 13.6,
    path: 'M11.2 7.4V6.8A4.5 4.6 0 0 0 2.2 6.8V17.2A4.6 4.6 0 0 0 11.4 17.2V15A4.6 4.6 0 0 0 2.2 15',
  },
  7: { width: 12, path: 'M.4 2.2H9.6L4.4 23V24' },
  8: {
    width: 13.8,
    path: 'M6.9 2.2A4.3 4.6 0 0 1 6.9 11.4A4.3 4.6 0 0 1 6.9 2.2ZM6.9 11.4A4.7 5.2 0 0 1 6.9 21.8A4.7 5.2 0 0 1 6.9 11.4Z',
  },
  9: {
    width: 13.6,
    path: 'M2.4 16.6V17.2A4.5 4.6 0 0 0 11.4 17.2V6.8A4.6 4.6 0 0 0 2.2 6.8V9A4.6 4.6 0 0 0 11.4 9',
  },
  '.': { width: 4.4, path: 'M2.2 24V19.4' },
  ',': { width: 4.6, path: 'M2.4 19.4V23.4L.8 27.6' },
  ':': { width: 4.4, path: 'M2.2 24V19.4M2.2 11V6.4' },
  ';': { width: 4.6, path: 'M2.4 19.4V23.4L.8 27.6M2.4 11V6.4' },
  '!': { width: 4.4, path: 'M2.2 0V15.6M2.2 19.4V24' },
  '?': {
    width: 12.8,
    path: 'M2 7.8V6.6A4.4 4.4 0 0 1 10.8 6.6C10.8 11 6.2 10.6 6.2 16M6.2 19.4V24',
  },
  '-': { width: 8, path: 'M0 12.4H8' },
  '+': { width: 12, path: 'M0 12.4H12M6 6.4V18.4' },
  '=': { width: 11, path: 'M0 8.6H11M0 16.2H11' },
  '/': { width: 10, path: 'M1.4 25L8.6 -1' },
  '#': { width: 15, path: 'M5.4 1L3.2 23M11.8 1L9.6 23M.8 8.2H14.8M.2 15.8H14.2' },
  '(': { width: 7.4, path: 'M6.4 -1.4C1 5.6 1 18.4 6.4 25.4' },
  ')': { width: 7.4, path: 'M1 -1.4C6.4 5.6 6.4 18.4 1 25.4' },
  "'": { width: 4.4, path: 'M2.2 0V7.4' },
  '"': { width: 11, path: 'M2.2 0V7.4M8.8 0V7.4' },
  '%': {
    width: 22,
    path: 'M2.2 5.4A3.2 3.4 0 0 1 8.6 5.4V6.6A3.2 3.4 0 0 1 2.2 6.6ZM13.4 17.4A3.2 3.4 0 0 1 19.8 17.4V18.6A3.2 3.4 0 0 1 13.4 18.6ZM15.6 0L6.4 24',
  },
  '&': {
    width: 15.4,
    path: 'M13.8 24L4.4 9.4C1.9 5.4 4 2.2 6.9 2.2C10 2.2 11.4 5.6 9.2 8.2C7 10.8 2.2 12.2 2.2 17C2.2 19.8 4.2 21.8 6.8 21.8C10.4 21.8 12.4 18.6 12.8 13.2',
  },
};

const SAME_LETTER: Record<string, string> = {
  '\u2019': "'",
  '\u2018': "'",
  '\u201c': '"',
  '\u201d': '"',
  '\u2013': '-',
  '\u2014': '-',
};

// Centred on 0, above the cap line or below the baseline.
const ACCENTS: Record<string, string> = {
  '\u0300': 'M-4 -9L1.4 -3.6',
  '\u0301': 'M4 -9L-1.4 -3.6',
  '\u0302': 'M-5 -3.4L0 -7.6L5 -3.4',
  '\u0303': 'M-5.4 -4.2C-3 -9 -1.2 -7.4 0 -6.2S3 -3.6 5.4 -8.2',
  '\u0304': 'M-5 -6H5',
  '\u0306': 'M-4.8 -8.6C-3.6 -4 3.6 -4 4.8 -8.6',
  '\u0307': 'M0 -8.6V-3.8',
  '\u0308': 'M-3.6 -8.6V-3.8M3.6 -8.6V-3.8',
  '\u030a': 'M-2.6 -6A2.6 2.6 0 0 1 2.6 -6A2.6 2.6 0 0 1 -2.6 -6Z',
  '\u030b': 'M-1 -9L-4.4 -3.6M5.4 -9L2 -3.6',
  '\u030c': 'M-5 -8.4L0 -4.2L5 -8.4',
  '\u0326': 'M.8 26.4L-.8 31',
  '\u0327': 'M0 23V27C3.2 27 3.2 31 -2 30.8',
};

export type Lettering = {
  width: number;
  letters: { x: number; path: string }[];
  accents: { x: number; path: string }[];
};

/** Null when the text holds a character that has no drawing here. */
export const letteringOf = (text: string): Lettering | null => {
  const letters: Lettering['letters'] = [];
  const accents: Lettering['accents'] = [];
  let end = 0;
  let centre = 0;

  for (const character of text.trim().toUpperCase().normalize('NFD')) {
    if (/\s/u.test(character)) {
      end += SPACE_WIDTH;
      continue;
    }
    const accent = ACCENTS[character];
    if (accent !== undefined) {
      accents.push({ x: centre, path: accent });
      continue;
    }
    const letter = LETTERS[SAME_LETTER[character] ?? character];
    if (letter === undefined) return null;
    const x = end === 0 ? 0 : end + LETTER_GAP;
    letters.push({ x, path: letter.path });
    centre = x + letter.width / 2;
    end = x + letter.width;
  }

  return { width: end, letters, accents };
};

export type WordFrame = {
  width: number;
  height: number;
  capHeight: number;
  capTop: number;
  lettering: Lettering | null;
};

const WORD_FRAME_HEIGHT = 60;
const WORD_FRAME_MARGIN = 19;
const WORD_CAP_HEIGHT = 27;
const ACCENTED_CAP_HEIGHT = 20;
const ACCENT_ROOM = 3;
const UNDRAWN_LETTER_WIDTH = 22;

const graphemeCount = (text: string): number =>
  [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].length;

export const wordFrame = (word: string): WordFrame => {
  const lettering = letteringOf(word);
  const hasAccents = lettering !== null && lettering.accents.length > 0;
  const capHeight = hasAccents ? ACCENTED_CAP_HEIGHT : WORD_CAP_HEIGHT;
  const textWidth =
    lettering === null
      ? graphemeCount(word) * UNDRAWN_LETTER_WIDTH
      : (lettering.width * capHeight) / CAP_HEIGHT;
  return {
    width: Math.max(WORD_FRAME_HEIGHT, Math.round(textWidth + 2 * WORD_FRAME_MARGIN)),
    height: WORD_FRAME_HEIGHT,
    capHeight,
    capTop: (WORD_FRAME_HEIGHT - capHeight) / 2 + (hasAccents ? ACCENT_ROOM : 0),
    lettering,
  };
};

/** Where the caret stands in the frame of the word, with the text up to the index before it. */
export const caretAt = (word: string, index: number): number => {
  const { width, capHeight, lettering } = wordFrame(word);
  const before = word.slice(0, index);
  if (lettering === null) return WORD_FRAME_MARGIN + graphemeCount(before) * UNDRAWN_LETTER_WIDTH;

  const scale = capHeight / CAP_HEIGHT;
  const start = (width - lettering.width * scale) / 2;
  const written = letteringOf(before)?.width ?? 0;
  if (written === 0) return start - (LETTER_GAP / 2) * scale;
  const spaces = before.length - before.trimEnd().length;
  return start + (written + spaces * SPACE_WIDTH + LETTER_GAP / 2) * scale;
};

export const caretIndexAt = (word: string, x: number): number => {
  const distanceTo = (index: number) => Math.abs(caretAt(word, index) - x);
  let nearest = 0;
  // The last of equals, which is never in the middle of a letter written with two codes.
  for (let index = 1; index <= word.length; index += 1) {
    if (distanceTo(index) <= distanceTo(nearest)) nearest = index;
  }
  return nearest;
};
