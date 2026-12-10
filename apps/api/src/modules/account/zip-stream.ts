import type { Readable, Writable } from 'node:stream';
import { crc32 } from 'node:zlib';

// In a classic field, the maximum value means the number is in the ZIP64 fields.
const MAX_UINT32 = 0xffffffff;
const MAX_UINT16 = 0xffff;

const FLAG_UTF8_NAMES = 0x0800;
const FLAG_DATA_DESCRIPTOR = 0x0008;

type WrittenEntry = {
  name: Buffer;
  flags: number;
  crc: number;
  size: number;
  offset: number;
  time: number;
  date: number;
};

// Entries are stored uncompressed: the large ones, pictures and video, are compressed already.
export class ZipStream {
  private offset = 0;
  private readonly writtenEntries: WrittenEntry[] = [];

  // Only tests lower the threshold, to reach ZIP64 cheaply.
  constructor(
    private readonly output: Writable,
    private readonly zip64Threshold = MAX_UINT32,
  ) {}

  async add(name: string, content: Buffer | Readable, modifiedAt = new Date()): Promise<void> {
    const encodedName = Buffer.from(name, 'utf8');
    const { time, date } = toDosTime(modifiedAt);
    const offset = this.offset;
    const hasKnownSize = Buffer.isBuffer(content);
    const flags = hasKnownSize ? FLAG_UTF8_NAMES : FLAG_UTF8_NAMES | FLAG_DATA_DESCRIPTOR;

    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(flags, 6);
    header.writeUInt16LE(0, 8);
    header.writeUInt16LE(time, 10);
    header.writeUInt16LE(date, 12);
    header.writeUInt16LE(encodedName.length, 26);

    if (hasKnownSize) {
      // Bytes in hand are JSON and pictures, far below 4 GB.
      const crc = crc32(content);
      header.writeUInt32LE(crc, 14);
      header.writeUInt32LE(content.length, 18);
      header.writeUInt32LE(content.length, 22);
      await this.write(Buffer.concat([header, encodedName, content]));
      this.writtenEntries.push({
        name: encodedName,
        flags,
        crc,
        size: content.length,
        offset,
        time,
        date,
      });
      return;
    }

    // The CRC and both sizes stay zero in the header: the data descriptor carries them.
    await this.write(Buffer.concat([header, encodedName]));
    let crc = 0;
    let size = 0;
    for await (const chunk of content) {
      const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array);
      crc = crc32(bytes, crc);
      size += bytes.length;
      await this.write(bytes);
    }

    const isZip64 = size > this.zip64Threshold;
    const descriptor = Buffer.alloc(isZip64 ? 24 : 16);
    descriptor.writeUInt32LE(0x08074b50, 0);
    descriptor.writeUInt32LE(crc, 4);
    if (isZip64) {
      descriptor.writeBigUInt64LE(BigInt(size), 8);
      descriptor.writeBigUInt64LE(BigInt(size), 16);
    } else {
      descriptor.writeUInt32LE(size, 8);
      descriptor.writeUInt32LE(size, 12);
    }
    await this.write(descriptor);

    this.writtenEntries.push({ name: encodedName, flags, crc, size, offset, time, date });
  }

  // Nothing may be added after.
  async finish(): Promise<void> {
    const directoryOffset = this.offset;
    for (const entry of this.writtenEntries) await this.write(this.directoryEntry(entry));
    const directoryLength = this.offset - directoryOffset;

    const entryCount = this.writtenEntries.length;
    const isZip64 =
      entryCount > Math.min(MAX_UINT16, this.zip64Threshold) ||
      directoryOffset > this.zip64Threshold ||
      directoryLength > this.zip64Threshold;
    if (isZip64) {
      const zip64EndRecord = Buffer.alloc(56);
      zip64EndRecord.writeUInt32LE(0x06064b50, 0);
      zip64EndRecord.writeBigUInt64LE(44n, 4);
      zip64EndRecord.writeUInt16LE(45, 12);
      zip64EndRecord.writeUInt16LE(45, 14);
      zip64EndRecord.writeBigUInt64LE(BigInt(entryCount), 24);
      zip64EndRecord.writeBigUInt64LE(BigInt(entryCount), 32);
      zip64EndRecord.writeBigUInt64LE(BigInt(directoryLength), 40);
      zip64EndRecord.writeBigUInt64LE(BigInt(directoryOffset), 48);

      const zip64Locator = Buffer.alloc(20);
      zip64Locator.writeUInt32LE(0x07064b50, 0);
      zip64Locator.writeBigUInt64LE(BigInt(this.offset), 8);
      zip64Locator.writeUInt32LE(1, 16);
      await this.write(Buffer.concat([zip64EndRecord, zip64Locator]));
    }

    const endRecord = Buffer.alloc(22);
    endRecord.writeUInt32LE(0x06054b50, 0);
    endRecord.writeUInt16LE(isZip64 ? MAX_UINT16 : entryCount, 8);
    endRecord.writeUInt16LE(isZip64 ? MAX_UINT16 : entryCount, 10);
    endRecord.writeUInt32LE(isZip64 ? MAX_UINT32 : directoryLength, 12);
    endRecord.writeUInt32LE(isZip64 ? MAX_UINT32 : directoryOffset, 16);
    await this.write(endRecord);
  }

  private directoryEntry({ name, flags, crc, size, offset, time, date }: WrittenEntry): Buffer {
    const isZip64 = size > this.zip64Threshold || offset > this.zip64Threshold;
    // All three numbers move to the extra field together, in the order the format lists them.
    const extraField = Buffer.alloc(isZip64 ? 28 : 0);
    if (isZip64) {
      extraField.writeUInt16LE(0x0001, 0);
      extraField.writeUInt16LE(24, 2);
      extraField.writeBigUInt64LE(BigInt(size), 4);
      extraField.writeBigUInt64LE(BigInt(size), 12);
      extraField.writeBigUInt64LE(BigInt(offset), 20);
    }

    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    // Made by Unix, so readers take the names as they are; 4.5 is the version that knows ZIP64.
    entry.writeUInt16LE((3 << 8) | 45, 4);
    entry.writeUInt16LE(isZip64 ? 45 : 20, 6);
    entry.writeUInt16LE(flags, 8);
    entry.writeUInt16LE(0, 10);
    entry.writeUInt16LE(time, 12);
    entry.writeUInt16LE(date, 14);
    entry.writeUInt32LE(crc, 16);
    entry.writeUInt32LE(isZip64 ? MAX_UINT32 : size, 20);
    entry.writeUInt32LE(isZip64 ? MAX_UINT32 : size, 24);
    entry.writeUInt16LE(name.length, 28);
    entry.writeUInt16LE(extraField.length, 30);
    // A regular file readable by everyone, in the high half of the external attributes.
    entry.writeUInt32LE((0o100644 << 16) >>> 0, 38);
    entry.writeUInt32LE(isZip64 ? MAX_UINT32 : offset, 42);
    return Buffer.concat([entry, name, extraField]);
  }

  private async write(bytes: Buffer): Promise<void> {
    this.offset += bytes.length;
    if (this.output.write(bytes)) return;
    await new Promise<void>((resolve, reject) => {
      const onDrain = () => {
        this.output.off('error', onError);
        resolve();
      };
      const onError = (error: Error) => {
        this.output.off('drain', onDrain);
        reject(error);
      };
      this.output.once('drain', onDrain);
      this.output.once('error', onError);
    });
  }
}

// Local MS-DOS time: two-second steps, from 1980.
const toDosTime = (moment: Date): { time: number; date: number } => {
  const year = Math.max(moment.getFullYear(), 1980);
  return {
    time:
      (moment.getHours() << 11) | (moment.getMinutes() << 5) | Math.floor(moment.getSeconds() / 2),
    date: ((year - 1980) << 9) | ((moment.getMonth() + 1) << 5) | moment.getDate(),
  };
};
