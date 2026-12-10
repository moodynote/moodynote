import { z } from 'zod';
import { assetIdSchema } from './primitives.js';

// Redis lists. A job stays in the working list until done, so one lost in a crash is taken again.
export const VIDEO_JOBS_KEY = 'moodynote:video:jobs';
export const VIDEO_WORKING_KEY = 'moodynote:video:working';

export const MAX_VIDEO_ATTEMPTS = 3;

export const videoJobSchema = z.object({
  assetId: assetIdSchema,
  attempt: z.number().int().nonnegative().default(0),
});
export type VideoJob = z.infer<typeof videoJobSchema>;

export const videoStorageKeys = (prefix: string) => ({
  original: `${prefix}.original`,
  converted: `${prefix}.mp4`,
});
