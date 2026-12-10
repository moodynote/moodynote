import { z } from 'zod';

export const TAG_MAX_LENGTH = 40;
/** Per board or card. */
export const TAG_MAX_COUNT = 12;

export const normalizeTag = (value: string): string =>
  value.trim().replace(/\s+/g, ' ').toLowerCase();

export const normalizeTags = (values: readonly string[]): string[] =>
  [...new Set(values.map(normalizeTag))]
    .filter((tag) => tag.length > 0 && tag.length <= TAG_MAX_LENGTH)
    .slice(0, TAG_MAX_COUNT);

export const tagsInputSchema = z
  .array(z.string().max(TAG_MAX_LENGTH * 4))
  .max(TAG_MAX_COUNT * 2)
  .transform(normalizeTags);

export const tagsSchema = z.array(z.string().min(1).max(TAG_MAX_LENGTH)).max(TAG_MAX_COUNT);
