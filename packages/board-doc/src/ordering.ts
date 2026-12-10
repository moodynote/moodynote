import { generateKeyBetween, generateNKeysBetween } from 'fractional-indexing';

export const indexBetween = (before: string | null, after: string | null): string =>
  generateKeyBetween(before, after);

export const indexAfter = (before: string | null): string => generateKeyBetween(before, null);

export const indexBefore = (after: string | null): string => generateKeyBetween(null, after);

export const indexesBetween = (
  before: string | null,
  after: string | null,
  count: number,
): string[] => generateNKeysBetween(before, after, count);

export type Orderable = { readonly id: string; readonly index: string };

/** Concurrent edits can produce equal indices, so the id breaks the tie. */
export const compareOrder = (a: Orderable, b: Orderable): number => {
  if (a.index !== b.index) return a.index < b.index ? -1 : 1;
  if (a.id === b.id) return 0;
  return a.id < b.id ? -1 : 1;
};

export const sortByOrder = <T extends Orderable>(items: readonly T[]): T[] =>
  [...items].sort(compareOrder);
