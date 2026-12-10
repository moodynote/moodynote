import type { ElementType } from '@moodynote/shared-types';
import * as Y from 'yjs';

export const ARROW_ELEMENT_ID_FIELDS = ['sourceElementId', 'targetElementId'] as const;
export const ARROW_POINT_FIELDS = ['sourcePoint', 'targetPoint'] as const;

/** A Yjs type can belong to one document only, so it is cloned. */
export const detach = (value: unknown): unknown =>
  value instanceof Y.AbstractType ? (value as { clone: () => unknown }).clone() : value;

export const numberField = (node: Y.Map<unknown>, field: string): number => {
  const value = node.get(field);
  return typeof value === 'number' ? value : 0;
};

export const asPoint = (value: unknown): { x: number; y: number } | null => {
  if (typeof value !== 'object' || value === null) return null;
  const { x, y } = value as { x?: unknown; y?: unknown };
  return typeof x === 'number' && typeof y === 'number' ? { x, y } : null;
};

/** A portal is never copied: linked_board_id is unique over live rows. */
export const isCopyable = (type: unknown): type is ElementType =>
  typeof type === 'string' && type !== 'container';
