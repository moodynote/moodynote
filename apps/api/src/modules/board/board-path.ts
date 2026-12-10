import { inArray } from 'drizzle-orm';
import type { Database } from '../../database/database.module';
import { boards } from '../../database/schema';

export type AncestorBoardRow = { id: string; title: string; parentBoardId: string | null };

const MAX_PATH_DEPTH = 12;

export const findAncestorBoards = async (
  db: Database,
  parentIds: readonly (string | null)[],
): Promise<Map<string, AncestorBoardRow>> => {
  const found = new Map<string, AncestorBoardRow>();
  let pendingIds = [...new Set(parentIds.flatMap((id) => (id === null ? [] : [id])))];
  for (let level = 0; level < MAX_PATH_DEPTH && pendingIds.length > 0; level += 1) {
    const rows = await db
      .select({ id: boards.id, title: boards.title, parentBoardId: boards.parentBoardId })
      .from(boards)
      .where(inArray(boards.id, pendingIds));
    for (const row of rows) found.set(row.id, row);
    pendingIds = [
      ...new Set(rows.flatMap((row) => (row.parentBoardId === null ? [] : [row.parentBoardId]))),
    ].filter((id) => !found.has(id));
  }
  return found;
};

// Nearest board last; the workspace's own canvas is left out.
export const pathOf = (
  row: { parentBoardId: string | null },
  ancestors: ReadonlyMap<string, AncestorBoardRow>,
): string[] => {
  const path: string[] = [];
  const visitedIds = new Set<string>();
  let nextId = row.parentBoardId;
  while (nextId !== null && !visitedIds.has(nextId)) {
    visitedIds.add(nextId);
    const board = ancestors.get(nextId);
    if (board === undefined) break;
    if (board.parentBoardId !== null) path.unshift(board.title);
    nextId = board.parentBoardId;
  }
  return path;
};
