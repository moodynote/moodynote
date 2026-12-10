import { sessionResponseSchema } from '@moodynote/shared-types';
import { ApiRequestError, apiRequest } from '../../lib/api-client';
import { hadSession, useSession } from './session-store';

// One refresh at a time: a late reuse of a refresh token is a replay, which ends every session.
let inFlight: Promise<string | null> | null = null;

const performRefresh = async (): Promise<string | null> => {
  try {
    const session = await apiRequest('/auth/refresh', {
      method: 'POST',
      schema: sessionResponseSchema,
      // Otherwise a failed refresh would start another refresh, without end.
      skipRefresh: true,
    });

    useSession.getState().signedIn(session.accessToken, session.user);
    return session.accessToken;
  } catch (error) {
    const hasLostSession =
      (error instanceof ApiRequestError &&
        (error.code === 'TOKEN_EXPIRED' || error.code === 'REFRESH_TOKEN_REUSED')) ||
      useSession.getState().user !== null ||
      hadSession();

    if (hasLostSession) useSession.getState().sessionExpired();
    else useSession.getState().signedOut();
    return null;
  }
};

export const refreshSession = async (): Promise<string | null> => {
  inFlight ??= performRefresh().finally(() => {
    inFlight = null;
  });

  return inFlight;
};
