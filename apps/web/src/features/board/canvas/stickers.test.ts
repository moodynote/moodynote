import { createBoardDoc, createElement, project } from '@moodynote/board-doc';
import { STAMP_WORD_MAX_LENGTH, type BoardId } from '@moodynote/shared-types';
import { describe, expect, it } from 'vitest';
import { readElements, setElementData, type CanvasElement } from './elements';
import {
  FIRST_STAMP_PAD,
  STAMP_SIZE,
  STAMP_TILES,
  addStamp,
  inkFor,
  readStampPad,
  readSticker,
  stampInk,
  stampOf,
  stampSize,
  stampedWord,
  withInk,
  withWord,
} from './stickers';

const BOARD = '11111111-1111-4111-8111-111111111111' as BoardId;
const NOW = new Date(2026, 2, 5, 23, 30);
const RED = '#c8402f';
const WHITE = '#fcfaf6';

const onlyElement = (doc: ReturnType<typeof createBoardDoc>): CanvasElement => {
  const [element, ...others] = readElements(doc);
  if (element === undefined || others.length > 0) throw new Error('expected one element');
  return element;
};

describe('a stamp pressed on the board', () => {
  it('keeps its mark and its ink, and projects', () => {
    const doc = createBoardDoc(BOARD);
    addStamp(doc, { x: 10.4, y: 20.6 }, { mark: 'love', color: RED });

    const element = onlyElement(doc);
    expect(element).toMatchObject({ x: 10, y: 21, width: STAMP_SIZE, height: STAMP_SIZE });
    expect(readSticker(element)).toEqual({ mark: 'love', color: RED });

    const { elements, rejected } = project(doc);
    expect(rejected).toEqual([]);
    expect(elements[0]).toMatchObject({ data: { mark: 'love', color: RED }, searchText: '' });
  });

  it('is found by its word, and is as wide as the word', () => {
    const doc = createBoardDoc(BOARD);
    addStamp(doc, { x: 0, y: 0 }, { word: 'Da rifare', color: RED });

    const element = onlyElement(doc);
    expect(stampedWord(element)).toBe('Da rifare');
    expect(element.width).toBeGreaterThan(element.height * 2);
    expect(element.width).toBeGreaterThan(stampSize({ word: 'No', color: RED }).width);
    expect(project(doc).elements[0]?.searchText).toBe('Da rifare');
  });

  it('is found by its date', () => {
    const doc = createBoardDoc(BOARD);
    addStamp(doc, { x: 0, y: 0 }, { date: '2026-03-05', color: RED });

    expect(project(doc).rejected).toEqual([]);
    expect(project(doc).elements[0]?.searchText).toBe('2026-03-05');
  });

  it('changes ink once placed', () => {
    const doc = createBoardDoc(BOARD);
    const id = addStamp(doc, { x: 0, y: 0 }, { mark: 'no', color: RED });
    setElementData(doc, id, { color: WHITE });

    expect(stampInk(onlyElement(doc))).toBe(WHITE);
    expect(project(doc).rejected).toEqual([]);
  });
});

describe('a sticker that is an emoji', () => {
  it('is still read, and has no ink to change', () => {
    const doc = createBoardDoc(BOARD);
    createElement(doc, {
      type: 'sticker',
      x: 0,
      y: 0,
      width: STAMP_SIZE,
      height: STAMP_SIZE,
      data: { emoji: '🔥' },
    });

    const element = onlyElement(doc);
    expect(readSticker(element)).toEqual({ emoji: '🔥' });
    expect(stampInk(element)).toBeNull();
    expect(project(doc).elements[0]?.searchText).toBe('🔥');
  });
});

describe('the stamp pad', () => {
  it('changes the ink of the stamp in hand alone', () => {
    const pad = withInk({ ...FIRST_STAMP_PAD, held: 'no' }, WHITE);
    expect(inkFor(pad, 'no')).toBe(WHITE);
    expect(inkFor(pad, 'yes')).toBe(inkFor(FIRST_STAMP_PAD, 'yes'));
  });

  it('takes up the word while one is typed, and puts it down once it is cleared', () => {
    const typed = withWord(FIRST_STAMP_PAD, ' Final ');
    expect(typed.held).toBe('word');
    expect(stampOf(typed, typed.held, NOW)).toMatchObject({ word: 'Final' });
    expect(withWord(typed, '  ').held).toBe(FIRST_STAMP_PAD.held);
  });

  it('cuts a word at what a stamp may hold', () => {
    const typed = withWord(FIRST_STAMP_PAD, 'a'.repeat(STAMP_WORD_MAX_LENGTH + 5));
    expect(typed.word).toHaveLength(STAMP_WORD_MAX_LENGTH);
  });

  it('stamps the day it is where the stamp is pressed', () => {
    expect(stampOf(FIRST_STAMP_PAD, 'date', NOW)).toMatchObject({ date: '2026-03-05' });
  });

  it('offers only stamps a board accepts', () => {
    const doc = createBoardDoc(BOARD);
    for (const tile of STAMP_TILES) {
      addStamp(doc, { x: 0, y: 0 }, stampOf(FIRST_STAMP_PAD, tile, NOW));
    }
    expect(project(doc).rejected).toEqual([]);
    expect(project(doc).elements).toHaveLength(STAMP_TILES.length);
  });

  it('comes back as it was stored', () => {
    const pad = withInk(withWord(FIRST_STAMP_PAD, 'Final'), WHITE);
    expect(readStampPad(JSON.parse(JSON.stringify(pad)))).toEqual(pad);
  });

  it('drops what it cannot use of what was stored', () => {
    expect(readStampPad(null)).toEqual(FIRST_STAMP_PAD);
    expect(readStampPad(['🔥'])).toEqual(FIRST_STAMP_PAD);
    expect(readStampPad({ held: 'word', word: ' ', inks: null }).held).toBe(FIRST_STAMP_PAD.held);
    expect(
      readStampPad({ held: 'gone', word: 7, inks: { yes: 'red', no: WHITE, gone: WHITE } }),
    ).toEqual({ held: FIRST_STAMP_PAD.held, word: '', inks: { no: WHITE } });
  });
});
