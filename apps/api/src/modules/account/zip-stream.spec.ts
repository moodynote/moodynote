import { PassThrough, Readable } from 'node:stream';
import { crc32 } from 'node:zlib';
import { ZipStream } from './zip-stream';

type ReadEntry = { name: string; bytes: Buffer; crc: number; zip64: boolean };

const unzip = (zip: Buffer): { entries: ReadEntry[]; zip64End: boolean } => {
  const endRecordOffset = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  let entryCount = zip.readUInt16LE(endRecordOffset + 10);
  let directoryOffset = zip.readUInt32LE(endRecordOffset + 16);
  const zip64End = directoryOffset === 0xffffffff;
  if (zip64End) {
    const locatorOffset = endRecordOffset - 20;
    expect(zip.readUInt32LE(locatorOffset)).toBe(0x07064b50);
    const zip64EndOffset = Number(zip.readBigUInt64LE(locatorOffset + 8));
    expect(zip.readUInt32LE(zip64EndOffset)).toBe(0x06064b50);
    entryCount = Number(zip.readBigUInt64LE(zip64EndOffset + 32));
    directoryOffset = Number(zip.readBigUInt64LE(zip64EndOffset + 48));
  }

  const entries: ReadEntry[] = [];
  let entryOffset = directoryOffset;
  for (let index = 0; index < entryCount; index += 1) {
    expect(zip.readUInt32LE(entryOffset)).toBe(0x02014b50);
    const crc = zip.readUInt32LE(entryOffset + 16);
    let size = zip.readUInt32LE(entryOffset + 24);
    const nameLength = zip.readUInt16LE(entryOffset + 28);
    const extraLength = zip.readUInt16LE(entryOffset + 30);
    let localHeaderOffset = zip.readUInt32LE(entryOffset + 42);
    const name = zip.toString('utf8', entryOffset + 46, entryOffset + 46 + nameLength);
    const zip64 = size === 0xffffffff;
    if (zip64) {
      const extraOffset = entryOffset + 46 + nameLength;
      expect(zip.readUInt16LE(extraOffset)).toBe(0x0001);
      size = Number(zip.readBigUInt64LE(extraOffset + 4));
      localHeaderOffset = Number(zip.readBigUInt64LE(extraOffset + 20));
    }

    expect(zip.readUInt32LE(localHeaderOffset)).toBe(0x04034b50);
    const dataOffset =
      localHeaderOffset +
      30 +
      zip.readUInt16LE(localHeaderOffset + 26) +
      zip.readUInt16LE(localHeaderOffset + 28);
    entries.push({ name, bytes: zip.subarray(dataOffset, dataOffset + size), crc, zip64 });
    entryOffset += 46 + nameLength + extraLength;
  }
  return { entries, zip64End };
};

const writeZip = async (addEntries: (zip: ZipStream) => Promise<void>, zip64Threshold?: number) => {
  const output = new PassThrough();
  const chunks: Buffer[] = [];
  output.on('data', (chunk: Buffer) => chunks.push(chunk));
  const zip = new ZipStream(output, zip64Threshold);
  await addEntries(zip);
  await zip.finish();
  output.end();
  return Buffer.concat(chunks);
};

describe('a zip written as it is sent', () => {
  it('holds bytes in hand and streamed bytes, under their names, as they were', async () => {
    const json = Buffer.from('{"name":"Ada"}');
    const picture = Buffer.from(Array.from({ length: 5000 }, (_, index) => index % 251));

    const zip = await writeZip(async (writer) => {
      await writer.add('profile.json', json);
      await writer.add(
        'files/Moodboard è/photo.webp',
        Readable.from([picture.subarray(0, 1200), picture.subarray(1200)]),
      );
      await writer.add('empty.txt', Readable.from([]));
    });

    const { entries, zip64End } = unzip(zip);
    expect(zip64End).toBe(false);
    expect(entries.map((entry) => entry.name)).toEqual([
      'profile.json',
      'files/Moodboard è/photo.webp',
      'empty.txt',
    ]);
    expect(entries[0]?.bytes.equals(json)).toBe(true);
    expect(entries[1]?.bytes.equals(picture)).toBe(true);
    expect(entries[1]?.crc).toBe(crc32(picture));
    expect(entries[2]?.bytes.length).toBe(0);
    expect(entries.some((entry) => entry.zip64)).toBe(false);
  });

  it('moves sizes and offsets past the ceiling into ZIP64, and the directory with them', async () => {
    const large = Buffer.alloc(40, 7);

    const zip = await writeZip(async (writer) => {
      await writer.add('small.json', Buffer.from('{}'));
      await writer.add('video.mp4', Readable.from([large]));
    }, 32);

    const { entries, zip64End } = unzip(zip);
    expect(zip64End).toBe(true);
    expect(entries[1]?.zip64).toBe(true);
    expect(entries[1]?.bytes.equals(large)).toBe(true);
    expect(entries[1]?.crc).toBe(crc32(large));
  });
});
