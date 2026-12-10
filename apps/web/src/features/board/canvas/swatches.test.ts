import { createBoardDoc, project } from '@moodynote/board-doc';
import type { BoardId } from '@moodynote/shared-types';
import { describe, expect, it } from 'vitest';
import { readElements } from './elements';
import { sizingPolicy } from './sizing';
import {
  SWATCH_STRIPE,
  addSwatch,
  extractPalette,
  samplePixels,
  readSwatch,
  setSwatchColors,
  swatchLayout,
} from './swatches';

const BOARD = '11111111-1111-4111-8111-111111111111' as BoardId;

const picture = (blocks: [string, number][], alpha = 255): Uint8ClampedArray => {
  const pixels: number[] = [];
  for (const [hex, count] of blocks) {
    const [r, g, b] = [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));
    for (let index = 0; index < count; index += 1) pixels.push(r ?? 0, g ?? 0, b ?? 0, alpha);
  }
  return new Uint8ClampedArray(pixels);
};

const isNearColor = (actual: string | undefined, wanted: string): boolean =>
  actual !== undefined &&
  [1, 3, 5].every(
    (offset) =>
      Math.abs(
        parseInt(actual.slice(offset, offset + 2), 16) -
          parseInt(wanted.slice(offset, offset + 2), 16),
      ) <= 3,
  );

describe('extractPalette', () => {
  it('finds the colours a picture is made of, the most of it first', () => {
    const palette = extractPalette(
      picture([
        ['#1e3a5f', 600],
        ['#e8d5b0', 300],
        ['#c0392b', 60],
      ]),
    );
    expect(palette).toHaveLength(3);
    expect(isNearColor(palette[0], '#1e3a5f')).toBe(true);
    expect(isNearColor(palette[1], '#e8d5b0')).toBe(true);
    expect(isNearColor(palette[2], '#c0392b')).toBe(true);
  });

  it('keeps a small accent rather than two shades of the background', () => {
    const palette = extractPalette(
      picture([
        ['#202020', 500],
        ['#242424', 500],
        ['#2a2a2a', 400],
        ['#f1c40f', 20],
      ]),
      2,
    );
    expect(palette.some((hex) => isNearColor(hex, '#f1c40f'))).toBe(true);
  });

  it('gives the same palette for the same picture', () => {
    const pixels = picture([
      ['#336699', 200],
      ['#99cc33', 150],
      ['#cc3366', 100],
      ['#eeeeee', 50],
    ]);
    expect(extractPalette(pixels)).toEqual(extractPalette(pixels));
  });

  it('counts nothing that is transparent', () => {
    expect(extractPalette(picture([['#ff0000', 100]], 0))).toEqual([]);
  });
});

describe('samplePixels', () => {
  it('takes every step-th pixel across and down, as they are', () => {
    const pixels = new Uint8ClampedArray(
      Array.from({ length: 8 }, (_, index) => [index, 0, 0, 255]).flat(),
    );
    expect([...samplePixels(pixels, 4, 2, 2)].filter((_, index) => index % 4 === 0)).toEqual([
      0, 2,
    ]);
    expect(samplePixels(pixels, 4, 2, 1)).toEqual(pixels);
  });
});

describe('a swatch on the board', () => {
  it('is a stripe per colour, never narrower than three, and projects', () => {
    expect(swatchLayout(1)).toEqual({
      width: SWATCH_STRIPE.width * 3,
      height: SWATCH_STRIPE.height,
    });
    expect(swatchLayout(5).width).toBe(SWATCH_STRIPE.width * 5);

    const doc = createBoardDoc(BOARD);
    addSwatch(doc, { x: 0, y: 0 }, ['#1e3a5f', '#e8d5b0'], null);
    const [swatch] = readElements(doc);
    if (swatch === undefined) throw new Error('nothing placed');
    expect(readSwatch(swatch)).toEqual({ colors: ['#1e3a5f', '#e8d5b0'], sourceAssetId: null });
    expect(project(doc).rejected).toEqual([]);
  });

  it('keeps each stripe its size when a colour is added', () => {
    const doc = createBoardDoc(BOARD);
    addSwatch(doc, { x: 0, y: 0 }, ['#111111', '#222222', '#333333', '#444444'], null);
    const [before] = readElements(doc);
    if (before === undefined) throw new Error('nothing placed');

    setSwatchColors(doc, before, ['#111111', '#222222', '#333333', '#444444', '#555555']);
    const [after] = readElements(doc);
    expect(after?.width).toBe(SWATCH_STRIPE.width * 5);
    expect(after?.height).toBe(SWATCH_STRIPE.height);
  });

  it('scales as one piece, in the proportions of its stripes', () => {
    expect(sizingPolicy('color_swatch', swatchLayout(5))).toMatchObject({
      kind: 'aspect',
      ratio: (SWATCH_STRIPE.width * 5) / SWATCH_STRIPE.height,
    });
  });
});
