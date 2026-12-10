import { boardIdSchema, type BoardId } from '@moodynote/shared-types';
import { BoardNotFoundError } from '../../common/errors/app-error';

/** A malformed id answers 404: distinguishing it would confirm the shape of a valid one. */
export const parseBoardId = (value: string): BoardId => {
  const parsed = boardIdSchema.safeParse(value);
  if (!parsed.success) throw new BoardNotFoundError(value);
  return parsed.data;
};
