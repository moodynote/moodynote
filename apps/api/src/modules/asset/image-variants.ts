import { IMAGE_VARIANT_WIDTHS, type AssetVariant } from '@moodynote/shared-types';
import sharp from 'sharp';

export type RenderedVariant = AssetVariant & { bytes: Buffer };

export type ProbedImage = { width: number; height: number; animated: boolean };

const WEBP_QUALITY = 80;

// libvips's default failOn 'warning' refuses the malformed EXIF many camera photos carry.
const openImage = (bytes: Buffer): sharp.Sharp => sharp(bytes, { failOn: 'error' });

export const probeImage = async (bytes: Buffer): Promise<ProbedImage | null> => {
  try {
    const metadata = await openImage(bytes).metadata();

    return {
      // autoOrient is the size after the EXIF rotation, as the browser shows it.
      width: metadata.autoOrient.width,
      height: metadata.autoOrient.height,
      animated: (metadata.pages ?? 1) > 1,
    };
  } catch {
    return null;
  }
};

// One resize at a time: libvips already spreads a single resize across its thread pool.
export const renderVariants = async (
  bytes: Buffer,
  probedImage: ProbedImage,
): Promise<RenderedVariant[]> => {
  // sharp resizes an animated image down to its first frame.
  if (probedImage.animated) return [];

  const rendered: RenderedVariant[] = [];

  for (const width of IMAGE_VARIANT_WIDTHS.filter((rung) => rung < probedImage.width)) {
    const { data: webpBytes, info: output } = await openImage(bytes)
      .rotate()
      .resize({ width, withoutEnlargement: true })
      .webp({ quality: WEBP_QUALITY })
      .toBuffer({ resolveWithObject: true });

    rendered.push({
      width: output.width,
      height: output.height,
      sizeBytes: webpBytes.length,
      bytes: webpBytes,
    });
  }

  return rendered.filter((variant) => variant.sizeBytes < bytes.length);
};

export const variantKey = (storageKey: string, width: number): string =>
  `${storageKey}.w${width}.webp`;
