import { describe, expect, it } from 'vitest';
import {
  chooseVariant,
  IMAGE_VARIANT_WIDTHS,
  variantWidthFor,
  type AssetVariant,
} from './asset.js';

const variant = (width: number, height = width): AssetVariant => ({
  width,
  height,
  sizeBytes: width * 10,
});

const storedVariants = IMAGE_VARIANT_WIDTHS.map((width) => variant(width));

describe('variantWidthFor', () => {
  it('asks for the narrowest rung that covers the space', () => {
    expect(variantWidthFor(1)).toBe(320);
    expect(variantWidthFor(320)).toBe(320);
    expect(variantWidthFor(321)).toBe(1024);
    expect(variantWidthFor(1024)).toBe(1024);
  });

  it('asks for the original once no rung is wide enough', () => {
    expect(variantWidthFor(1025)).toBeNull();
    expect(variantWidthFor(4000)).toBeNull();
  });
});

describe('chooseVariant', () => {
  it('serves the original when nothing was asked for', () => {
    expect(chooseVariant(storedVariants, undefined)).toBeNull();
  });

  it('serves the narrowest rendition that fills the request', () => {
    expect(chooseVariant(storedVariants, 100)?.width).toBe(320);
    expect(chooseVariant(storedVariants, 320)?.width).toBe(320);
    expect(chooseVariant(storedVariants, 500)?.width).toBe(1024);
  });

  it('falls back to the original when no rendition is large enough', () => {
    expect(chooseVariant(storedVariants, 2000)).toBeNull();
  });

  it('falls back to the original when there are no renditions at all', () => {
    expect(chooseVariant([], 320)).toBeNull();
  });

  it('serves what was actually stored, not what the ladder says', () => {
    expect(chooseVariant([variant(640)], 320)?.width).toBe(640);
  });
});
