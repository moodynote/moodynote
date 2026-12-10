import { describe, expect, it } from 'vitest';
import { makePdf, pageSize } from './pdf';

const decodeLatin1 = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');

const page = (jpeg: string, width: number, height: number) => ({
  jpeg: new TextEncoder().encode(jpeg),
  pixelSize: { width: width * 2, height: height * 2 },
  boardSize: { width, height },
});

describe('pageSize', () => {
  it('is the board at 72 points to 96 units', () => {
    expect(pageSize({ width: 1200, height: 800 })).toEqual({ width: 900, height: 600 });
  });

  it('shrinks a board too large for a reader to 200 inches on its longest side', () => {
    expect(pageSize({ width: 40_000, height: 10_000 })).toEqual({ width: 14_400, height: 3600 });
  });
});

describe('makePdf', () => {
  it('writes a page per picture, each object where the table says it is', async () => {
    const text = decodeLatin1(
      new Uint8Array(
        await makePdf([page('first picture', 1200, 800), page('second', 400, 400)]).arrayBuffer(),
      ),
    );

    expect(text.startsWith('%PDF-1.4\n')).toBe(true);
    expect(text).toContain('/Kids [3 0 R 6 0 R] /Count 2');
    expect(text).toContain('/MediaBox [0 0 900 600]');
    expect(text).toContain('/MediaBox [0 0 300 300]');
    expect(text).toContain('/Width 2400 /Height 1600');
    expect(text).toContain('/Length 13 >>\nstream\nfirst picture\nendstream');

    const start = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(text)?.[1]);
    const table = text.slice(start).split('\n');
    expect(table[0]).toBe('xref');
    expect(table[1]).toBe('0 9');
    for (let number = 1; number <= 8; number += 1) {
      const offset = Number(table[2 + number]?.slice(0, 10));
      expect(text.slice(offset).startsWith(`${String(number)} 0 obj\n`)).toBe(true);
    }
  });
});
