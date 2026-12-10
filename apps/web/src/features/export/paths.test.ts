import type { BoardId } from '@moodynote/shared-types';
import { describe, expect, it } from 'vitest';
import { boardPaths, fileName } from './paths';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}` as BoardId;
const board = (n: number, title: string, parent: number | null = null) => ({
  id: id(n),
  title,
  parentBoardId: parent === null ? null : id(parent),
});

describe('fileName', () => {
  it('keeps a title any system accepts, accents included', () => {
    expect(fileName('Città di notte', 'Board')).toBe('Città di notte');
  });

  it('replaces what a system refuses, and drops a trailing dot', () => {
    expect(fileName('a/b: "c"?.', 'Board')).toBe('a_b_ _c__');
    expect(fileName(' ... ', 'Board')).toBe('Board');
  });
});

describe('boardPaths', () => {
  it('puts each board under the folders of the boards above it', () => {
    expect(
      boardPaths(
        [
          board(1, 'Studio'),
          board(2, 'Forest', 1),
          board(3, 'Moss', 2),
          board(4, 'Sea', 1),
          board(5, 'Elsewhere'),
        ],
        'Board',
      ),
    ).toEqual([
      { id: id(1), path: 'Studio' },
      { id: id(2), path: 'Studio/Forest' },
      { id: id(3), path: 'Studio/Forest/Moss' },
      { id: id(4), path: 'Studio/Sea' },
      { id: id(5), path: 'Elsewhere' },
    ]);
  });

  it('tells two boards of one name under one parent apart', () => {
    expect(
      boardPaths([board(1, 'Root'), board(2, 'Ideas', 1), board(3, 'ideas', 1)], 'Board').map(
        ({ path }) => path,
      ),
    ).toEqual(['Root', 'Root/Ideas', 'Root/ideas (2)']);
  });

  it('places a board whose parent is not listed at the top, and walks no circle', () => {
    expect(
      boardPaths([board(1, 'Lost', 9), board(2, 'A', 3), board(3, 'B', 2)], 'Board').map(
        ({ path }) => path,
      ),
    ).toEqual(['Lost']);
  });
});
