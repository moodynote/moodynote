import { describe, expect, it } from 'vitest';
import { crc32, makeZip } from './zip';

const encodeText = (value: string) => new TextEncoder().encode(value);

const readZip = async (blob: Blob) => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const view = new DataView(bytes.buffer);
  const endRecordOffset = bytes.length - 22;
  expect(view.getUint32(endRecordOffset, true)).toBe(0x06054b50);
  const count = view.getUint16(endRecordOffset + 10, true);
  let entryOffset = view.getUint32(endRecordOffset + 16, true);
  const files: { name: string; data: string; crc: number }[] = [];
  for (let index = 0; index < count; index += 1) {
    expect(view.getUint32(entryOffset, true)).toBe(0x02014b50);
    const size = view.getUint32(entryOffset + 24, true);
    const nameLength = view.getUint16(entryOffset + 28, true);
    const localHeaderOffset = view.getUint32(entryOffset + 42, true);
    const name = new TextDecoder().decode(
      bytes.subarray(entryOffset + 46, entryOffset + 46 + nameLength),
    );
    const contentStart = localHeaderOffset + 30 + view.getUint16(localHeaderOffset + 26, true);
    files.push({
      name,
      data: new TextDecoder().decode(bytes.subarray(contentStart, contentStart + size)),
      crc: view.getUint32(entryOffset + 16, true),
    });
    entryOffset += 46 + nameLength;
  }
  return files;
};

describe('crc32', () => {
  it('gives the check value of the standard', () => {
    expect(crc32(encodeText('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });
});

describe('makeZip', () => {
  it('stores each file whole under its name, folders and accents included', async () => {
    const files = await readZip(
      makeZip([
        { name: 'Art/Forest level.png', data: encodeText('png bytes') },
        { name: 'Art/Città.pdf', data: encodeText('pdf bytes') },
      ]),
    );
    expect(files).toEqual([
      { name: 'Art/Forest level.png', data: 'png bytes', crc: crc32(encodeText('png bytes')) },
      { name: 'Art/Città.pdf', data: 'pdf bytes', crc: crc32(encodeText('pdf bytes')) },
    ]);
  });
});
