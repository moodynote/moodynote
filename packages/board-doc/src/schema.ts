import type { BoardId } from '@moodynote/shared-types';

// Every key below is stored in each board document: renaming one is a migration, not a refactor.
export const BOARD_DOC_ELEMENTS = 'elements';
export const BOARD_DOC_META = 'meta';

export const META_FIELD = {
  boardId: 'boardId',
  showDotGrid: 'showDotGrid',
  snapToGrid: 'snapToGrid',
  snapToCards: 'snapToCards',
} as const;

export const ELEMENT_FIELD = {
  type: 'type',
  x: 'x',
  y: 'y',
  width: 'w',
  height: 'h',
  rotation: 'rotation',
  /** Fractional index; elements render sorted by index, then by id. */
  index: 'index',
  /** When set, x and y are relative to this frame. */
  parentId: 'parentId',
  locked: 'locked',
  tags: 'tags',
  data: 'data',
} as const;

export const NOTE_TEXT_FIELD = 'text';

const DOC_NAME_PREFIX = 'board:';

export const boardDocName = (boardId: BoardId): string => `${DOC_NAME_PREFIX}${boardId}`;

export const parseBoardDocName = (name: string): string | null =>
  name.startsWith(DOC_NAME_PREFIX) ? name.slice(DOC_NAME_PREFIX.length) : null;
