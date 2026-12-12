import {
  VIDEO_JOBS_KEY,
  VIDEO_WORKING_KEY,
  videoJobSchema,
  type VideoJob,
} from '@moodynote/shared-types';
import type Redis from 'ioredis';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Logger } from 'pino';
import type { Outcome } from './convert';

const JOB_WAIT_TIMEOUT_SECONDS = 5;

const readJob = (raw: string): VideoJob | null => {
  try {
    const parsed = videoJobSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
};

export const runVideoQueue = (
  blockingRedis: Redis,
  commandRedis: Redis,
  handle: (job: VideoJob, folder: string) => Promise<Outcome>,
  logger: Logger,
): { stop: () => void; counts: () => Promise<{ waiting: number; working: number }> } => {
  let isStopping = false;

  const processJobs = async () => {
    // Jobs a stopped worker left in the working list are queued again; the stack runs one worker.
    while (
      (await blockingRedis.lmove(VIDEO_WORKING_KEY, VIDEO_JOBS_KEY, 'LEFT', 'RIGHT')) !== null
    ) {
      logger.warn('a video conversion left unfinished is queued again');
    }

    while (!isStopping) {
      const raw = await blockingRedis.blmove(
        VIDEO_JOBS_KEY,
        VIDEO_WORKING_KEY,
        'RIGHT',
        'LEFT',
        JOB_WAIT_TIMEOUT_SECONDS,
      );
      if (raw === null) continue;

      const job = readJob(raw);
      const folder = await mkdtemp(join(tmpdir(), 'moodynote-video-'));
      try {
        if (job === null) {
          logger.error({ raw }, 'a video job that cannot be read is dropped');
        } else {
          const outcome = await handle(job, folder);
          logger.info({ assetId: job.assetId, outcome }, 'video conversion');
          if (outcome === 'retry') {
            await blockingRedis.lpush(
              VIDEO_JOBS_KEY,
              JSON.stringify({ ...job, attempt: job.attempt + 1 }),
            );
          }
        }
      } catch (error: unknown) {
        logger.error({ err: error, raw }, 'a video conversion failed for good');
      } finally {
        await blockingRedis.lrem(VIDEO_WORKING_KEY, 1, raw);
        await rm(folder, { recursive: true, force: true });
      }
    }
  };

  void processJobs().catch((error: unknown) =>
    logger.error({ err: error }, 'the video queue stopped'),
  );

  return {
    stop: () => {
      isStopping = true;
    },
    counts: async () => ({
      waiting: await commandRedis.llen(VIDEO_JOBS_KEY),
      working: await commandRedis.llen(VIDEO_WORKING_KEY),
    }),
  };
};
