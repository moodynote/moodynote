import { sniffImageType } from './image-type';

const withPrefix = (bytes: number[], length = 64): Buffer => {
  const buffer = Buffer.alloc(length);
  Buffer.from(bytes).copy(buffer);
  return buffer;
};

const riff = (brand: string): Buffer => {
  const buffer = Buffer.alloc(64);
  Buffer.from([0x52, 0x49, 0x46, 0x46]).copy(buffer);
  buffer.write(brand, 8, 'latin1');
  return buffer;
};

const isoBmff = (brand: string): Buffer => {
  const buffer = Buffer.alloc(64);
  Buffer.from([0x00, 0x00, 0x00, 0x20, 0x66, 0x74, 0x79, 0x70]).copy(buffer);
  buffer.write(brand, 8, 'latin1');
  return buffer;
};

describe('sniffImageType', () => {
  it('recognises the accepted formats by their signature', () => {
    expect(sniffImageType(withPrefix([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(sniffImageType(withPrefix([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe(
      'image/png',
    );
    expect(sniffImageType(withPrefix([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]))).toBe('image/gif');
    expect(sniffImageType(riff('WEBP'))).toBe('image/webp');
    expect(sniffImageType(isoBmff('avif'))).toBe('image/avif');
  });

  it('refuses a document however it was declared', () => {
    expect(sniffImageType(Buffer.from('<!doctype html><script>alert(1)</script>'))).toBeNull();
    expect(
      sniffImageType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>')),
    ).toBeNull();
    expect(sniffImageType(Buffer.from('%PDF-1.7'))).toBeNull();
  });

  it('refuses a RIFF container that is not WebP, such as a wav file', () => {
    expect(sniffImageType(riff('WAVE'))).toBeNull();
  });

  it('refuses an ISO container that is not AVIF, such as an mp4', () => {
    expect(sniffImageType(isoBmff('isom'))).toBeNull();
  });

  it('refuses bytes too short to carry a signature rather than reading past the end', () => {
    expect(sniffImageType(Buffer.from([0xff, 0xd8]))).toBeNull();
    expect(sniffImageType(Buffer.alloc(0))).toBeNull();
    expect(sniffImageType(riff('WEBP').subarray(0, 10))).toBeNull();
  });
});

describe('icons', () => {
  it('accepts an icon', () => {
    expect(sniffImageType(Buffer.from('0000010004001010', 'hex'))).toBe('image/x-icon');
  });

  it('refuses a cursor, which shares everything but the type field', () => {
    expect(sniffImageType(Buffer.from('0000020004001010', 'hex'))).toBeNull();
  });
});
