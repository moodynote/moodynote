import type { Board, BoardId } from '@moodynote/shared-types';

const FORBIDDEN_FILE_NAME_CHARACTERS = new Set(['\\', '/', ':', '*', '?', '"', '<', '>', '|']);

export const fileName = (title: string, fallback: string): string => {
  const name = Array.from(title, (character) =>
    FORBIDDEN_FILE_NAME_CHARACTERS.has(character) || character < ' ' ? '_' : character,
  )
    .join('')
    .trim()
    // Windows drops a trailing dot or space, which would give one file two names in the zip.
    .replace(/[. ]+$/, '')
    .slice(0, 120);
  return name === '' ? fallback : name;
};

export const boardPaths = (
  boards: readonly Pick<Board, 'id' | 'title' | 'parentBoardId'>[],
  fallback: string,
): { id: BoardId; path: string }[] => {
  const listedIds = new Set(boards.map((board) => board.id));
  const childrenByParent = new Map<BoardId | null, typeof boards>();
  for (const board of boards) {
    const parent =
      board.parentBoardId !== null && listedIds.has(board.parentBoardId)
        ? board.parentBoardId
        : null;
    childrenByParent.set(parent, [...(childrenByParent.get(parent) ?? []), board]);
  }

  const paths: { id: BoardId; path: string }[] = [];
  const walk = (parent: BoardId | null, folder: string, ancestorIds: Set<BoardId>) => {
    const countsByName = new Map<string, number>();
    for (const board of childrenByParent.get(parent) ?? []) {
      if (ancestorIds.has(board.id)) continue;
      const baseName = fileName(board.title, fallback);
      const key = baseName.toLocaleLowerCase();
      const count = (countsByName.get(key) ?? 0) + 1;
      countsByName.set(key, count);
      const name = count === 1 ? baseName : `${baseName} (${String(count)})`;
      const path = folder === '' ? name : `${folder}/${name}`;
      paths.push({ id: board.id, path });
      walk(board.id, path, new Set([...ancestorIds, board.id]));
    }
  };
  walk(null, '', new Set());
  return paths;
};
