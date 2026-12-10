import { asDataMap, createElement, ELEMENT_FIELD, getElements } from '@moodynote/board-doc';
import type { Board, BoardId, ElementId } from '@moodynote/shared-types';
import { STORED_ACCENT_COLOR } from '@moodynote/ui';
import type * as Y from 'yjs';
import { type CanvasElement } from './elements';
import { CONTAINER_SIZE } from './sizing';

export const linkedBoardId = (element: CanvasElement): BoardId | null => {
  if (element.type !== 'container') return null;
  const value = asDataMap(element.node.get(ELEMENT_FIELD.data))?.get('linkedBoardId');
  return typeof value === 'string' ? (value as BoardId) : null;
};

// Null titles means the board list is still loading.
export const pointsNowhere = (
  boardId: BoardId | null,
  titles: Map<string, string> | null,
): boolean => boardId !== null && titles !== null && !titles.has(boardId);

export const containerTitle = (element: CanvasElement): string | null => {
  const value = asDataMap(element.node.get(ELEMENT_FIELD.data))?.get('title');
  return typeof value === 'string' && value.length > 0 ? value : null;
};

export const findUnplacedChildren = (
  doc: Y.Doc,
  boards: Board[],
  parentBoardId: BoardId,
): Board[] => {
  const placedBoardIds = new Set<string>();
  for (const node of getElements(doc).values()) {
    const target = asDataMap(node.get(ELEMENT_FIELD.data))?.get('linkedBoardId');
    if (typeof target === 'string') placedBoardIds.add(target);
  }

  return boards.filter(
    (board) => board.parentBoardId === parentBoardId && !placedBoardIds.has(board.id),
  );
};

// The title is a copy for exports; a rename writes only the board row.
export const placeContainer = (
  doc: Y.Doc,
  board: Board,
  position: { x: number; y: number },
): ElementId =>
  createElement(doc, {
    type: 'container',
    x: Math.round(position.x),
    y: Math.round(position.y),
    width: CONTAINER_SIZE.width,
    height: CONTAINER_SIZE.height,
    data: { linkedBoardId: board.id, title: board.title, color: STORED_ACCENT_COLOR, icon: null },
  });

export const containerIcon = (element: CanvasElement): string | null => {
  const value = asDataMap(element.node.get(ELEMENT_FIELD.data))?.get('icon');
  return typeof value === 'string' && value.length > 0 ? value : null;
};

export const outgrownPortals = (
  stored: readonly CanvasElement[],
): { id: ElementId; x: number; y: number; width: number; height: number }[] =>
  stored
    .filter(
      (element) =>
        element.type === 'container' &&
        (element.width !== CONTAINER_SIZE.width || element.height !== CONTAINER_SIZE.height),
    )
    .map((element) => ({
      id: element.id,
      x: Math.round(element.x - (CONTAINER_SIZE.width - element.width) / 2),
      y: Math.round(element.y - (CONTAINER_SIZE.height - element.height) / 2),
      width: CONTAINER_SIZE.width,
      height: CONTAINER_SIZE.height,
    }));
