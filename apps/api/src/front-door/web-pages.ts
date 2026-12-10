import type { NextFunction, Request, Response } from 'express';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.map': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

// Best first.
const PRECOMPRESSED_ENCODINGS = [
  { name: 'br', suffix: '.br' },
  { name: 'gzip', suffix: '.gz' },
] as const;

const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';
const REVALIDATE_CACHE = 'no-cache';

const isApiOrRealtimePath = (path: string): boolean =>
  ['/api', '/realtime'].some((prefix) => path === prefix || path.startsWith(`${prefix}/`));

export const webPages = (folder: string) => {
  const root = resolve(folder);

  return async (request: Request, response: Response, next: NextFunction): Promise<void> => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      next();
      return;
    }
    let path: string;
    try {
      path = decodeURIComponent(request.path);
    } catch {
      response.status(400).end();
      return;
    }
    if (isApiOrRealtimePath(path)) {
      next();
      return;
    }

    const file = await findFileInRoot(root, path);
    if (file !== null) {
      await sendFile(
        request,
        response,
        file,
        path.startsWith('/assets/') ? IMMUTABLE_CACHE : REVALIDATE_CACHE,
      );
      return;
    }
    if (path.startsWith('/assets/')) {
      response.status(404).end();
      return;
    }
    const page = await findFileInRoot(root, '/index.html');
    if (page === null) {
      next();
      return;
    }
    await sendFile(request, response, page, REVALIDATE_CACHE);
  };
};

const findFileInRoot = async (root: string, path: string): Promise<string | null> => {
  const file = resolve(join(root, path));
  if (!file.startsWith(`${root}${sep}`)) return null;
  const fileStats = await stat(file).catch(() => null);
  return fileStats?.isFile() === true ? file : null;
};

const acceptedEncodings = (header: string | undefined): Set<string> =>
  new Set(
    (header ?? '')
      .split(',')
      .map((part) => part.trim().split(';'))
      .filter(([, quality]) => quality === undefined || !/^\s*q=0(\.0*)?\s*$/.test(quality))
      .map(([name]) => (name ?? '').trim().toLowerCase()),
  );

const sendFile = async (
  request: Request,
  response: Response,
  file: string,
  cacheControl: string,
): Promise<void> => {
  const browserEncodings = acceptedEncodings(request.headers['accept-encoding']);
  let chosen: { path: string; encoding: string | null } = { path: file, encoding: null };
  let hasVariants = false;
  for (const { name, suffix } of PRECOMPRESSED_ENCODINGS) {
    const variantStats = await stat(`${file}${suffix}`).catch(() => null);
    if (variantStats === null) continue;
    hasVariants = true;
    if (chosen.encoding === null && browserEncodings.has(name))
      chosen = { path: `${file}${suffix}`, encoding: name };
  }

  const chosenStats = await stat(chosen.path);
  const etag = `W/"${chosenStats.size.toString(16)}-${Math.floor(chosenStats.mtimeMs).toString(16)}${chosen.encoding === null ? '' : `-${chosen.encoding}`}"`;
  response.setHeader(
    'Content-Type',
    CONTENT_TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream',
  );
  response.setHeader('Cache-Control', cacheControl);
  response.setHeader('ETag', etag);
  if (hasVariants) response.setHeader('Vary', 'Accept-Encoding');
  if (chosen.encoding !== null) response.setHeader('Content-Encoding', chosen.encoding);

  if (request.headers['if-none-match'] === etag) {
    response.status(304).end();
    return;
  }
  response.setHeader('Content-Length', chosenStats.size);
  if (request.method === 'HEAD') {
    response.status(200).end();
    return;
  }
  response.status(200);
  createReadStream(chosen.path).pipe(response);
};
