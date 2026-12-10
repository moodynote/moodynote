import { z } from 'zod';
import { elementTypeSchema } from './element.js';
import { boardIdSchema, elementIdSchema } from './primitives.js';
import { normalizeTags, tagsSchema } from './tag.js';

export const SEARCH_MAX_WORDS = 8;

// The database matches each word as the start of a word.
export const searchWords = (query: string): string[] =>
  query
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 0)
    .slice(0, SEARCH_MAX_WORDS);

export const searchQuerySchema = z
  .object({
    q: z.string().max(200).default(''),
    tags: z
      .string()
      .max(1000)
      .default('')
      .transform((value) => normalizeTags(value.split(','))),
  })
  .refine((query) => searchWords(query.q).length > 0 || query.tags.length > 0, {
    message: 'A search needs a word or a tag',
  });
export type SearchQuery = z.infer<typeof searchQuerySchema>;

export const searchBoardSchema = z.object({
  id: boardIdSchema,
  title: z.string(),
  icon: z.string().nullable(),
  iconColor: z.string().nullable(),
  tags: tagsSchema,
});
export type SearchBoard = z.infer<typeof searchBoardSchema>;

export const searchCardSchema = z.object({
  id: elementIdSchema,
  boardId: boardIdSchema,
  boardTitle: z.string(),
  type: elementTypeSchema,
  // Cut to a line or two from the start.
  text: z.string(),
  tags: tagsSchema,
});
export type SearchCard = z.infer<typeof searchCardSchema>;

export const searchResultSchema = z.object({
  boards: z.array(searchBoardSchema),
  cards: z.array(searchCardSchema),
});
export type SearchResult = z.infer<typeof searchResultSchema>;

/** Most used first. */
export const workspaceTagsSchema = z.object({
  tags: z.array(z.object({ tag: z.string(), count: z.number().int().nonnegative() })),
});
export type WorkspaceTags = z.infer<typeof workspaceTagsSchema>;
