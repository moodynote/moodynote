import type { AssetId, VideoJob } from '@moodynote/shared-types';
import type { Logger } from 'pino';
import { describe, expect, it, vi } from 'vitest';
import type { Outcome } from './convert';
import { runVideoQueue } from './queue';

const JOB: VideoJob = { assetId: '01a03f32-e0e6-7ef4-81e4-92e38995f2ba' as AssetId, attempt: 0 };

const fakeRedis = (waiting: string[]) => {
  const removed: string[] = [];
  const queuedAgain: string[] = [];
  const redis = {
    lmove: () => Promise.resolve(null),
    // An empty queue answers after a moment, as the real one does after its timeout.
    blmove: () =>
      new Promise<string | null>((resolve) => {
        const next = waiting.shift();
        if (next === undefined) setTimeout(() => resolve(null), 5);
        else resolve(next);
      }),
    lrem: (_key: string, _count: number, raw: string) => {
      removed.push(raw);
      return Promise.resolve(1);
    },
    lpush: (_key: string, raw: string) => {
      queuedAgain.push(raw);
      return Promise.resolve(1);
    },
  };
  return { redis: redis as never, removed, queuedAgain };
};

const fakeLogger = () => {
  const errors: string[] = [];
  const logger = {
    info: () => undefined,
    warn: () => undefined,
    error: (_fields: unknown, message: string) => {
      errors.push(message);
    },
  };
  return { logger: logger as unknown as Logger, errors };
};

describe('runVideoQueue', () => {
  it('drops a job that is not JSON and goes on to the next', async () => {
    const { redis, removed } = fakeRedis(['not json at all', JSON.stringify(JOB)]);
    const { logger, errors } = fakeLogger();
    const handle = vi.fn<(job: VideoJob, folder: string) => Promise<Outcome>>(() =>
      Promise.resolve('ready'),
    );

    const queue = runVideoQueue(redis, redis, handle, logger);
    await vi.waitFor(() => expect(removed).toHaveLength(2));
    queue.stop();

    expect(errors).toEqual(['a video job that cannot be read is dropped']);
    expect(handle).toHaveBeenCalledTimes(1);
    expect(handle.mock.calls[0]?.[0]).toEqual(JOB);
    expect(removed).toEqual(['not json at all', JSON.stringify(JOB)]);
  });

  it('drops a job that is JSON of another shape', async () => {
    const { redis, removed } = fakeRedis([JSON.stringify({ asset: 'nothing' })]);
    const { logger, errors } = fakeLogger();
    const handle = vi.fn<(job: VideoJob, folder: string) => Promise<Outcome>>(() =>
      Promise.resolve('ready'),
    );

    const queue = runVideoQueue(redis, redis, handle, logger);
    await vi.waitFor(() => expect(removed).toHaveLength(1));
    queue.stop();

    expect(errors).toEqual(['a video job that cannot be read is dropped']);
    expect(handle).not.toHaveBeenCalled();
  });

  it('queues again, one attempt later, a job that asks to be retried', async () => {
    const { redis, removed, queuedAgain } = fakeRedis([JSON.stringify(JOB)]);
    const { logger } = fakeLogger();

    const queue = runVideoQueue(redis, redis, () => Promise.resolve('retry'), logger);
    await vi.waitFor(() => expect(removed).toHaveLength(1));
    queue.stop();

    expect(queuedAgain).toEqual([JSON.stringify({ ...JOB, attempt: 1 })]);
  });
});
