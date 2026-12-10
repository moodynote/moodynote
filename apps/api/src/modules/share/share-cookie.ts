import type { CookieOptions, Response } from 'express';
import { SHARE_TOKEN_TTL_SECONDS } from '../auth/token.service';

export const SHARE_COOKIE_NAME = 'mn_sh';

export const shareCookiePath = (token: string): string => `/api/public/shares/${token}`;

export const setShareCookie = (
  response: Response,
  token: string,
  session: string,
  publicUrl: string,
): void => {
  const options: CookieOptions = {
    httpOnly: true,
    secure: publicUrl.startsWith('https://'),
    sameSite: 'lax',
    path: shareCookiePath(token),
    maxAge: SHARE_TOKEN_TTL_SECONDS * 1000,
  };
  response.cookie(SHARE_COOKIE_NAME, session, options);
};
