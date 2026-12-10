import type { CookieOptions, Response } from 'express';
import { REFRESH_COOKIE_TTL_SECONDS } from './token.service';

export const REFRESH_COOKIE_NAME = 'mn_rt';

// Scoped to the auth routes, so the token rides no ordinary request and reaches no request log.
// SameSite=Lax is enough: the whole application is served from one origin.
export const REFRESH_COOKIE_PATH = '/api/auth';

const buildOptions = (publicUrl: string): CookieOptions => ({
  httpOnly: true,
  // A browser drops a Secure cookie on plain http, so this follows PUBLIC_URL, not NODE_ENV.
  secure: publicUrl.startsWith('https://'),
  sameSite: 'lax',
  path: REFRESH_COOKIE_PATH,
});

export const setRefreshCookie = (response: Response, token: string, publicUrl: string): void => {
  response.cookie(REFRESH_COOKIE_NAME, token, {
    ...buildOptions(publicUrl),
    // Outlives the token, so the server can tell an expired session from a stranger.
    maxAge: REFRESH_COOKIE_TTL_SECONDS * 1000,
  });
};

// The attributes must match those it was set with, or the browser keeps the cookie.
export const clearRefreshCookie = (response: Response, publicUrl: string): void => {
  response.clearCookie(REFRESH_COOKIE_NAME, buildOptions(publicUrl));
};
