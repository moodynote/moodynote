const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let remainder = n;
    for (let k = 0; k < 8; k += 1)
      remainder = remainder & 1 ? 0xedb88320 ^ (remainder >>> 1) : remainder >>> 1;
    table[n] = remainder >>> 0;
  }
  return table;
})();

export const crc32 = (bytes: Uint8Array): number => {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0) ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};

type Entry = { name: Uint8Array; data: Uint8Array; crc: number; offset: number };

const EARLIEST_DOS_DATE = (0 << 9) | (1 << 5) | 1;

const UTF8_NAMES_FLAG = 0x0800;

const allocateHeader = (size: number): { view: DataView; bytes: Uint8Array } => {
  const bytes = new Uint8Array(size);
  return { view: new DataView(bytes.buffer), bytes };
};

export const makeZip = (files: readonly { name: string; data: Uint8Array }[]): Blob => {
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const entries: Entry[] = [];
  let offset = 0;

  for (const file of files) {
    const name = encoder.encode(file.name);
    const crc = crc32(file.data);
    const localHeader = allocateHeader(30);
    localHeader.view.setUint32(0, 0x04034b50, true);
    localHeader.view.setUint16(4, 20, true);
    localHeader.view.setUint16(6, UTF8_NAMES_FLAG, true);
    localHeader.view.setUint16(8, 0, true);
    localHeader.view.setUint16(10, 0, true);
    localHeader.view.setUint16(12, EARLIEST_DOS_DATE, true);
    localHeader.view.setUint32(14, crc, true);
    localHeader.view.setUint32(18, file.data.length, true);
    localHeader.view.setUint32(22, file.data.length, true);
    localHeader.view.setUint16(26, name.length, true);
    localHeader.view.setUint16(28, 0, true);
    parts.push(localHeader.bytes, name, file.data);
    entries.push({ name, data: file.data, crc, offset });
    offset += 30 + name.length + file.data.length;
  }

  const directoryStart = offset;
  for (const entry of entries) {
    const centralHeader = allocateHeader(46);
    centralHeader.view.setUint32(0, 0x02014b50, true);
    centralHeader.view.setUint16(4, 20, true);
    centralHeader.view.setUint16(6, 20, true);
    centralHeader.view.setUint16(8, UTF8_NAMES_FLAG, true);
    centralHeader.view.setUint16(10, 0, true);
    centralHeader.view.setUint16(12, 0, true);
    centralHeader.view.setUint16(14, EARLIEST_DOS_DATE, true);
    centralHeader.view.setUint32(16, entry.crc, true);
    centralHeader.view.setUint32(20, entry.data.length, true);
    centralHeader.view.setUint32(24, entry.data.length, true);
    centralHeader.view.setUint16(28, entry.name.length, true);
    centralHeader.view.setUint32(42, entry.offset, true);
    parts.push(centralHeader.bytes, entry.name);
    offset += 46 + entry.name.length;
  }

  const endRecord = allocateHeader(22);
  endRecord.view.setUint32(0, 0x06054b50, true);
  endRecord.view.setUint16(8, entries.length, true);
  endRecord.view.setUint16(10, entries.length, true);
  endRecord.view.setUint32(12, offset - directoryStart, true);
  endRecord.view.setUint32(16, directoryStart, true);
  parts.push(endRecord.bytes);

  return new Blob(parts as BlobPart[], { type: 'application/zip' });
};
