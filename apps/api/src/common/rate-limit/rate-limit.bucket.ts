import { createHash } from 'node:crypto';
import type { Request } from 'express';

const ACCOUNT_DIGEST_LENGTH = 22;

// request.ip is the real client only when TRUST_PROXY_HOPS matches the proxies in front.
export const addressBucket = (request: Request): string => {
  const address = request.ip ?? request.socket.remoteAddress ?? 'unknown';
  return `${request.method}:${request.path}:${address}`;
};

// The email is hashed so that a store listing its keys does not show it.
export const accountBucket = (request: Request): string | null => {
  const body: unknown = request.body;
  if (typeof body !== 'object' || body === null) return null;

  const email = (body as { email?: unknown }).email;
  if (typeof email !== 'string') return null;

  const normalizedEmail = email.trim().toLowerCase();
  if (normalizedEmail === '') return null;

  const digest = createHash('sha256')
    .update(normalizedEmail)
    .digest('base64url')
    .slice(0, ACCOUNT_DIGEST_LENGTH);
  return `${request.method}:${request.path}:account:${digest}`;
};
