import type { AssetId, VideoJob } from '@moodynote/shared-types';
import { describe, expect, it, vi } from 'vitest';
import { convertVideo, type VideoPorts } from './convert';

const JOB: VideoJob = { assetId: '01a03f32-e0e6-7ef4-81e4-92e38995f2ba' as AssetId, attempt: 0 };

const fakePorts = (overrides: Partial<VideoPorts> = {}) => {
  const uploads: string[] = [];
  const base: VideoPorts = {
    readAsset: vi.fn().mockResolvedValue({ storageKey: 'assets/w/video-1.original' }),
    download: vi.fn().mockResolvedValue(undefined),
    upload: vi.fn((key: string) => {
      uploads.push(key);
      return Promise.resolve(key.endsWith('.mp4') ? 5_000_000 : 20_000);
    }),
    saveReady: vi.fn().mockResolvedValue(undefined),
    saveFailed: vi.fn().mockResolvedValue(undefined),
    tools: {
      convert: vi.fn().mockResolvedValue(undefined),
      probe: vi.fn().mockResolvedValue({ width: 1920, height: 1080, durationSeconds: 12.5 }),
      cover: vi.fn().mockResolvedValue(undefined),
    },
    ...overrides,
  };
  return { ports: base, uploads };
};

describe('convertVideo', () => {
  it('stores the MP4 and a cover at each rung, and points the asset at the MP4', async () => {
    const { ports: given, uploads } = fakePorts();

    await expect(convertVideo(JOB, '/tmp/x', given)).resolves.toBe('ready');

    expect(uploads).toEqual([
      'assets/w/video-1.mp4.w320.webp',
      'assets/w/video-1.mp4.w1024.webp',
      'assets/w/video-1.mp4',
    ]);
    expect(given.saveReady).toHaveBeenCalledWith(JOB.assetId, {
      storageKey: 'assets/w/video-1.mp4',
      sizeBytes: 5_000_000,
      width: 1920,
      height: 1080,
      durationSeconds: 12.5,
      variants: [
        { width: 320, height: 180, sizeBytes: 20_000 },
        { width: 1024, height: 576, sizeBytes: 20_000 },
      ],
    });
  });

  it('takes the cover halfway through a video shorter than two seconds', async () => {
    const { ports: given } = fakePorts();
    vi.mocked(given.tools.probe).mockResolvedValue({ width: 300, height: 200, durationSeconds: 1 });

    await convertVideo(JOB, '/tmp/x', given);

    expect(vi.mocked(given.tools.cover).mock.calls[0]?.[3]).toBe(0.5);
    // A video narrower than every rung keeps one cover at its own width.
    expect(vi.mocked(given.saveReady).mock.calls[0]?.[1].variants).toEqual([
      { width: 300, height: 200, sizeBytes: 20_000 },
    ]);
  });

  it('asks to be tried again, and on the last attempt says the video failed', async () => {
    const { ports: given } = fakePorts();
    vi.mocked(given.tools.convert).mockRejectedValue(new Error('not a video'));

    await expect(convertVideo(JOB, '/tmp/x', given)).resolves.toBe('retry');
    expect(given.saveFailed).not.toHaveBeenCalled();

    await expect(
      convertVideo({ assetId: JOB.assetId, attempt: 2 }, '/tmp/x', given),
    ).rejects.toThrow('not a video');
    expect(given.saveFailed).toHaveBeenCalledWith(JOB.assetId);
  });

  it('does nothing for an asset that is gone', async () => {
    const { ports: given } = fakePorts({ readAsset: vi.fn().mockResolvedValue(null) });

    await expect(convertVideo(JOB, '/tmp/x', given)).resolves.toBe('gone');
    expect(given.download).not.toHaveBeenCalled();
  });
});
