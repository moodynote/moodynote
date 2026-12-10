import { ApiRequestError } from '../../lib/api-client';

export type GoneReason = 'deleted' | 'no-access' | 'failed';

const statusOf = (error: unknown): number | null =>
  error instanceof ApiRequestError ? error.status : null;

// The socket does not refuse a board deleted while open, so the path request is what finds it gone.
export const goneReason = (transportError: unknown, pathError: unknown): GoneReason | null => {
  for (const error of [transportError, pathError]) {
    const status = statusOf(error);
    if (status === 404) return 'deleted';
    if (status === 403) return 'no-access';
  }
  return transportError == null ? null : 'failed';
};
