import { sign, verify } from 'jsonwebtoken';

// Differs from the access and asset audiences, so no user token passes as a service token.
export const SERVICE_AUDIENCE = 'service';

// Short, so a leaked token is worth little, yet long enough for one request and its retries.
const SERVICE_TOKEN_TTL_SECONDS = 60;

export const createServiceTokenSigner =
  (secret: string): (() => string) =>
  () =>
    sign({ sub: 'realtime' }, secret, {
      algorithm: 'HS256',
      audience: SERVICE_AUDIENCE,
      expiresIn: SERVICE_TOKEN_TTL_SECONDS,
    });

export const createApiTokenCheck =
  (secret: string): ((token: string) => boolean) =>
  (token) => {
    try {
      // The subject is checked too: this service's own tokens carry the same audience.
      verify(token, secret, { algorithms: ['HS256'], audience: SERVICE_AUDIENCE, subject: 'api' });
      return true;
    } catch {
      return false;
    }
  };
