import type { ImageMimeType } from '@moodynote/shared-types';

const SIGNATURES: { mime: ImageMimeType; offset: number; bytes: readonly number[] }[] = [
  { mime: 'image/jpeg', offset: 0, bytes: [0xff, 0xd8, 0xff] },
  { mime: 'image/png', offset: 0, bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  { mime: 'image/gif', offset: 0, bytes: [0x47, 0x49, 0x46, 0x38] },
  { mime: 'image/x-icon', offset: 0, bytes: [0x00, 0x00, 0x01, 0x00] },
];

const CONTAINER_BRANDS: { mime: ImageMimeType; prefix: readonly number[]; brand: string }[] = [
  { mime: 'image/webp', prefix: [0x52, 0x49, 0x46, 0x46], brand: 'WEBP' },
  { mime: 'image/avif', prefix: [0x66, 0x74, 0x79, 0x70], brand: 'avif' },
];

const startsWith = (buffer: Buffer, offset: number, bytes: readonly number[]): boolean =>
  buffer.length >= offset + bytes.length &&
  bytes.every((byte, index) => buffer[offset + index] === byte);

// SVG is refused: it can carry a script, and no signature tells a harmless one from a hostile one.
export const sniffImageType = (buffer: Buffer): ImageMimeType | null => {
  for (const { mime, offset, bytes } of SIGNATURES) {
    if (startsWith(buffer, offset, bytes)) return mime;
  }

  for (const { mime, prefix, brand } of CONTAINER_BRANDS) {
    // RIFF starts at byte 0 and ISO-BMFF's ftyp at byte 4; both put the brand at byte 8.
    const prefixOffset = mime === 'image/webp' ? 0 : 4;
    if (!startsWith(buffer, prefixOffset, prefix)) continue;
    if (buffer.subarray(8, 12).toString('latin1') === brand) return mime;
  }

  return null;
};
