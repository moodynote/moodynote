import { Readable } from 'node:stream';
import { MAX_VIDEO_BYTES, VIDEO_JOBS_KEY } from '@moodynote/shared-types';
import { UploadTooLargeError } from '../../common/errors/app-error';
import { StreamRefusedError } from '../../storage/storage.service';
import { parseRange } from './asset.controller';
import { VideoService } from './video.service';

const WORKSPACE = '01a03f32-e0e6-7ef4-81e4-92e38995f2ba' as never;
const USER = 'user' as never;

const createService = (existing: Record<string, unknown> | null = null) => {
  const assets = {
    findByHash: jest.fn().mockResolvedValue(existing),
    insert: jest.fn((row: Record<string, unknown>) => ({ ...row, createdAt: new Date() })),
  };
  const storage = {
    putStream: jest.fn(
      async (
        _key: string,
        body: AsyncIterable<unknown>,
        _type: string,
        maxBytes: number,
        onChunk: (chunk: Buffer) => void,
      ) => {
        let total = 0;
        for await (const value of body) {
          const chunk = value as Buffer;
          total += chunk.length;
          if (total > maxBytes) throw new StreamRefusedError('too large');
          onChunk(chunk);
        }
        return total;
      },
    ),
    delete: jest.fn().mockResolvedValue(undefined),
  };
  const redis = { lpush: jest.fn().mockResolvedValue(1) };
  return {
    videos: new VideoService(assets as never, storage as never, redis as never),
    assets,
    storage,
    redis,
  };
};

const createBody = (...chunks: string[]) =>
  Readable.from(chunks.map((chunk) => Buffer.from(chunk)));

describe('VideoService.upload', () => {
  it('streams the original, records it as being converted, and queues its conversion', async () => {
    const { videos, storage, redis } = createService();

    const asset = await videos.upload(
      WORKSPACE,
      USER,
      createBody('a moving ', 'picture'),
      'trailer.mov',
    );

    expect(storage.putStream.mock.calls[0]?.[0]).toMatch(/^assets\/.+\/video-.+\.original$/);
    expect(asset).toMatchObject({
      mimeType: 'application/octet-stream',
      sizeBytes: 'a moving picture'.length,
      originalFilename: 'trailer.mov',
      metadata: { video: { status: 'converting', durationSeconds: null } },
    });
    expect(redis.lpush).toHaveBeenCalledWith(
      VIDEO_JOBS_KEY,
      JSON.stringify({ assetId: asset.id, attempt: 0 }),
    );
  });

  it('keeps one asset for the same video twice, and lets the second copy go', async () => {
    const { videos, storage, redis } = createService({
      id: 'earlier',
      workspaceId: WORKSPACE,
      sha256: 'x'.repeat(64),
      mimeType: 'video/mp4',
      sizeBytes: 7,
      storageKey: 'assets/w/video-earlier.mp4',
      originalFilename: 'trailer.mov',
      metadata: {},
      createdBy: USER,
      createdAt: new Date(),
    });

    const asset = await videos.upload(WORKSPACE, USER, createBody('the same'), 'again.mov');

    expect(asset.id).toBe('earlier');
    expect(storage.delete).toHaveBeenCalledTimes(1);
    expect(redis.lpush).not.toHaveBeenCalled();
  });

  it('refuses a body past the ceiling', async () => {
    const { videos, storage } = createService();
    storage.putStream.mockRejectedValueOnce(new StreamRefusedError('too large'));

    await expect(videos.upload(WORKSPACE, USER, createBody('x'), 'big.mov')).rejects.toBeInstanceOf(
      UploadTooLargeError,
    );
    expect(MAX_VIDEO_BYTES).toBe(1024 * 1024 * 1024);
  });
});

describe('parseRange', () => {
  it('reads one range from its start, open or closed, and nothing else', () => {
    expect(parseRange('bytes=0-')).toEqual({ start: 0, end: undefined });
    expect(parseRange('bytes=100-199')).toEqual({ start: 100, end: 199 });
    expect(parseRange('bytes=-500')).toBeUndefined();
    expect(parseRange('bytes=0-1,5-9')).toBeUndefined();
    expect(parseRange('bytes=9-1')).toBeUndefined();
    expect(parseRange(undefined)).toBeUndefined();
  });
});
