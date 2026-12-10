import sharp from 'sharp';
import { probeImage, renderVariants, variantKey, type ProbedImage } from './image-variants';

const noisyImage = (width: number, height: number): sharp.Sharp =>
  sharp({
    create: {
      width,
      height,
      channels: 3,
      background: '#101010',
      noise: { type: 'gaussian', mean: 128, sigma: 60 },
    },
  });

const png = (width: number, height: number): Promise<Buffer> =>
  noisyImage(width, height).png().toBuffer();

const probed = (width: number, height: number, animated = false): ProbedImage => ({
  width,
  height,
  animated,
});

// Written by hand because sharp's create of two pages comes back as a single frame.
const twoFrameGif = (): Buffer => {
  const header = '47 49 46 38 39 61 01 00 01 00 80 00 00 00 00 00 ff ff ff';
  const frame = '21 f9 04 00 00 00 00 00 2c 00 00 00 00 01 00 01 00 00 02 02 44 01 00';

  return Buffer.from((header + frame + frame + '3b').replace(/\s/g, ''), 'hex');
};

describe('probeImage', () => {
  it('reads the dimensions of an image', async () => {
    expect(await probeImage(await png(1600, 900))).toEqual({
      width: 1600,
      height: 900,
      animated: false,
    });
  });

  it('reports an image with more than one frame as animated', async () => {
    expect(await probeImage(twoFrameGif())).toEqual({ width: 1, height: 1, animated: true });
  });

  it('returns null for bytes that are not an image', async () => {
    expect(await probeImage(Buffer.from('not an image at all'))).toBeNull();
  });
});

describe('renderVariants', () => {
  it('renders one WebP per rung the image is wider than, in proportion', async () => {
    const rendered = await renderVariants(await png(1600, 900), probed(1600, 900));

    expect(rendered.map((variant) => variant.width)).toEqual([320, 1024]);
    expect(rendered.map((variant) => variant.height)).toEqual([180, 576]);

    for (const variant of rendered) {
      const metadata = await sharp(variant.bytes).metadata();
      expect(metadata.format).toBe('webp');
      expect(metadata.width).toBe(variant.width);
      expect(variant.sizeBytes).toBe(variant.bytes.length);
    }
  });

  it('skips a rung the image is not wider than', async () => {
    const rendered = await renderVariants(await png(700, 500), probed(700, 500));

    expect(rendered.map((variant) => variant.width)).toEqual([320]);
  });

  it('renders nothing for an image narrower than the first rung', async () => {
    expect(await renderVariants(await png(200, 200), probed(200, 200))).toEqual([]);
  });

  it('renders nothing for an animated image, which would come back as one frame', async () => {
    const bytes = await png(1600, 900);

    expect(await renderVariants(bytes, probed(1600, 900, true))).toEqual([]);
  });

  it('drops a rendition that weighs more than the original', async () => {
    const original = await noisyImage(1600, 900).jpeg({ quality: 1 }).toBuffer();
    const rendered = await renderVariants(original, probed(1600, 900));

    expect(rendered.map((variant) => variant.width)).not.toContain(1024);
    for (const variant of rendered) {
      expect(variant.sizeBytes).toBeLessThan(original.length);
    }
  });

  it('turns a photograph the right way up before resizing it', async () => {
    const portraitStoredLandscape = 6;
    const rotated = await noisyImage(1600, 900)
      .withMetadata({ orientation: portraitStoredLandscape })
      .jpeg()
      .toBuffer();

    expect(await probeImage(rotated)).toMatchObject({ width: 900, height: 1600 });

    const rendered = await renderVariants(rotated, probed(900, 1600));
    expect(rendered.map((variant) => variant.width)).toEqual([320]);
    expect(rendered[0]?.height).toBe(569);
  });
});

describe('variantKey', () => {
  it('keeps a rendition under the original object key', () => {
    expect(variantKey('assets/ws/abc123', 320)).toBe('assets/ws/abc123.w320.webp');
  });
});
