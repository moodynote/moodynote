import { describe, expect, it } from 'vitest';
import { ApiRequestError } from '../../lib/api-client';
import { goneReason } from './board-gone';

const apiError = (status: number) =>
  new ApiRequestError(status, { code: 'INTERNAL_ERROR', message: String(status) });

describe('why a board can no longer be shown', () => {
  it('is nothing while the board opens and its path answers', () => {
    expect(goneReason(null, null)).toBeNull();
  });

  it('is a deleted board when the socket or the path says it does not exist', () => {
    expect(goneReason(apiError(404), null)).toBe('deleted');
    expect(goneReason(null, apiError(404))).toBe('deleted');
  });

  it('is a closed door when the socket or the path refuses this account', () => {
    expect(goneReason(apiError(403), null)).toBe('no-access');
    expect(goneReason(null, apiError(403))).toBe('no-access');
  });

  it("takes the socket's word over the path's", () => {
    expect(goneReason(apiError(403), apiError(404))).toBe('no-access');
  });

  it('is a failure for any other refusal, and nothing for a path that merely failed to load', () => {
    expect(goneReason(apiError(503), null)).toBe('failed');
    expect(goneReason(apiError(401), null)).toBe('failed');
    expect(goneReason(null, apiError(503))).toBeNull();
    expect(goneReason(null, new TypeError('Failed to fetch'))).toBeNull();
  });
});
