import {
  IMAGE_VARIANT_WIDTHS,
  MAX_VIDEO_ATTEMPTS,
  videoStorageKeys,
  type AssetVariant,
  type VideoJob,
} from '@moodynote/shared-types';
import { join } from 'node:path';

export type VideoTools = {
  convert: (input: string, output: string) => Promise<void>;
  probe: (file: string) => Promise<{ width: number; height: number; durationSeconds: number }>;
  cover: (input: string, output: string, width: number, atSeconds: number) => Promise<void>;
};

export type VideoPorts = {
  readAsset: (id: string) => Promise<{ storageKey: string } | null>;
  download: (key: string, file: string) => Promise<void>;
  /** Resolves to the number of bytes written. */
  upload: (key: string, file: string, contentType: string) => Promise<number>;
  saveReady: (
    id: string,
    ready: {
      storageKey: string;
      sizeBytes: number;
      width: number;
      height: number;
      durationSeconds: number;
      variants: AssetVariant[];
    },
  ) => Promise<void>;
  saveFailed: (id: string) => Promise<void>;
  tools: VideoTools;
};

export type Outcome = 'ready' | 'retry' | 'failed' | 'gone';

export const convertVideo = async (
  job: VideoJob,
  folder: string,
  ports: VideoPorts,
): Promise<Outcome> => {
  const asset = await ports.readAsset(job.assetId);
  if (asset === null) return 'gone';

  const prefix = asset.storageKey.replace(/\.(original|mp4)$/, '');
  const keys = videoStorageKeys(prefix);
  const originalPath = join(folder, 'original');
  const convertedPath = join(folder, 'converted.mp4');

  try {
    await ports.download(keys.original, originalPath);
    await ports.tools.convert(originalPath, convertedPath);
    const { width, height, durationSeconds } = await ports.tools.probe(convertedPath);

    const coverAtSeconds = Math.min(1, durationSeconds / 2);
    const variants: AssetVariant[] = [];
    for (const rung of IMAGE_VARIANT_WIDTHS) {
      const coverWidth = Math.min(rung, width);
      const coverPath = join(folder, `cover-${String(rung)}.webp`);
      await ports.tools.cover(convertedPath, coverPath, coverWidth, coverAtSeconds);
      const sizeBytes = await ports.upload(
        `${keys.converted}.w${String(coverWidth)}.webp`,
        coverPath,
        'image/webp',
      );
      variants.push({
        width: coverWidth,
        height: Math.round((height * coverWidth) / width),
        sizeBytes,
      });
    }

    const sizeBytes = await ports.upload(keys.converted, convertedPath, 'video/mp4');
    await ports.saveReady(job.assetId, {
      storageKey: keys.converted,
      sizeBytes,
      width,
      height,
      durationSeconds,
      // A narrow video gives several rungs the same width; one cover per width is kept.
      variants: variants.filter(
        (variant, index) => variants.findIndex((other) => other.width === variant.width) === index,
      ),
    });
    return 'ready';
  } catch (error: unknown) {
    if (job.attempt + 1 < MAX_VIDEO_ATTEMPTS) return 'retry';
    await ports.saveFailed(job.assetId);
    throw error;
  }
};
