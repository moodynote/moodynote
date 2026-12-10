import { describe, expect, it } from 'vitest';
import { hexToHsv, hsvToHex } from './color-math';

describe('hexToHsv and hsvToHex', () => {
  it('round-trips a colour through the picker and back', () => {
    for (const hex of ['#3366ff', '#f8e186', '#1c5f59', '#e5484d']) {
      const hsv = hexToHsv(hex);
      expect(hsv).not.toBeNull();
      expect(hsv === null ? '' : hsvToHex(hsv)).toBe(hex);
    }
  });

  it('holds the edges: black, white, and a pure primary', () => {
    expect(hexToHsv('#000000')).toEqual({ h: 0, s: 0, v: 0 });
    expect(hexToHsv('#ffffff')).toEqual({ h: 0, s: 0, v: 1 });
    expect(hexToHsv('#00ff00')).toEqual({ h: 120, s: 1, v: 1 });
    expect(hsvToHex({ h: 120, s: 1, v: 1 })).toBe('#00ff00');
  });

  it('takes the six digits with or without their hash, and nothing else', () => {
    expect(hexToHsv('3366ff')).toEqual(hexToHsv('#3366ff'));
    expect(hexToHsv(' #3366ff ')).toEqual(hexToHsv('#3366ff'));
    expect(hexToHsv('#36f')).toBeNull();
    expect(hexToHsv('#3366fg')).toBeNull();
    expect(hexToHsv('')).toBeNull();
  });
});
