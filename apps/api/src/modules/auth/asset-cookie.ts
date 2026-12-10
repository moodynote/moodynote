import type { CookieOptions, Response } from 'express';
import { ASSET_TOKEN_TTL_SECONDS } from './token.service';

export const ASSET_COOKIE_NAME = 'mn_as';

// Every route under this path is a GET that reads bytes, so the cookie leaves nothing to forge.
export const ASSET_COOKIE_PATH = '/api/assets';

const buildOptions = (publicUrl: string): CookieOptions => ({
  httpOnly: true,
  // A browser drops a Secure cookie on plain http, so this follows PUBLIC_URL, not NODE_ENV.
  secure: publicUrl.startsWith('https://'),
  sameSite: 'lax',
  path: ASSET_COOKIE_PATH,
});

export const setAssetCookie = (response: Response, token: string, publicUrl: string): void => {
  response.cookie(ASSET_COOKIE_NAME, token, {
    ...buildOptions(publicUrl),
    maxAge: ASSET_TOKEN_TTL_SECONDS * 1000,
  });
};

// The attributes must match those it was set with, or the browser keeps the cookie.
export const clearAssetCookie = (response: Response, publicUrl: string): void => {
  response.clearCookie(ASSET_COOKIE_NAME, buildOptions(publicUrl));
};
