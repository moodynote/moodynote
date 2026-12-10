import { constants, createPublicKey, verify, type webcrypto } from 'node:crypto';

export type PublishedKey = webcrypto.JsonWebKey & { kid?: string; use?: string; alg?: string };

export type IdClaims = {
  iss: string;
  sub: string;
  aud: string | string[];
  exp: number;
  iat?: number;
  nonce?: string;
  azp?: string;
  email?: string;
  email_verified?: boolean | string;
  name?: string;
  given_name?: string;
  family_name?: string;
  preferred_username?: string;
};

export class IdTokenError extends Error {}

// The provider may have rotated its keys.
export class UnknownKeyError extends IdTokenError {}

const CLOCK_SKEW_SECONDS = 120;

type SigningAlgorithm = {
  kty: 'RSA' | 'EC' | 'OKP';
  hash: string | null;
  pssSalt?: number;
};

// No none and no shared-secret algorithm: a signature the client could make itself proves nothing.
const ALLOWED_ALGORITHMS: Record<string, SigningAlgorithm> = {
  RS256: { kty: 'RSA', hash: 'sha256' },
  RS384: { kty: 'RSA', hash: 'sha384' },
  RS512: { kty: 'RSA', hash: 'sha512' },
  PS256: { kty: 'RSA', hash: 'sha256', pssSalt: 32 },
  PS384: { kty: 'RSA', hash: 'sha384', pssSalt: 48 },
  PS512: { kty: 'RSA', hash: 'sha512', pssSalt: 64 },
  ES256: { kty: 'EC', hash: 'sha256' },
  ES384: { kty: 'EC', hash: 'sha384' },
  ES512: { kty: 'EC', hash: 'sha512' },
  EdDSA: { kty: 'OKP', hash: null },
};

const decodeSegment = (encoded: string | undefined): Record<string, unknown> => {
  if (encoded === undefined || encoded === '') throw new IdTokenError('Not a token');
  try {
    const parsed: unknown = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (typeof parsed !== 'object' || parsed === null) throw new IdTokenError('Not a token');
    return parsed as Record<string, unknown>;
  } catch {
    throw new IdTokenError('Not a token');
  }
};

const isSignedBy = (
  key: PublishedKey,
  algorithm: SigningAlgorithm,
  signingInput: Buffer,
  signature: Buffer,
) => {
  try {
    const publicKey = createPublicKey({ key, format: 'jwk' });
    if (algorithm.pssSalt !== undefined) {
      return verify(
        algorithm.hash,
        signingInput,
        {
          key: publicKey,
          padding: constants.RSA_PKCS1_PSS_PADDING,
          saltLength: algorithm.pssSalt,
        },
        signature,
      );
    }
    if (algorithm.kty === 'EC') {
      return verify(
        algorithm.hash,
        signingInput,
        { key: publicKey, dsaEncoding: 'ieee-p1363' },
        signature,
      );
    }
    return verify(algorithm.hash, signingInput, publicKey, signature);
  } catch {
    return false;
  }
};

export const verifyIdToken = (
  token: string,
  expected: {
    keys: readonly PublishedKey[];
    issuer: string;
    clientId: string;
    nonce: string;
    now?: number;
  },
): IdClaims => {
  const parts = token.split('.');
  if (parts.length !== 3) throw new IdTokenError('Not a token');
  const [encodedHeader, encodedPayload, encodedSignature] = parts as [string, string, string];
  const header = decodeSegment(encodedHeader);
  const algorithm = typeof header.alg === 'string' ? ALLOWED_ALGORITHMS[header.alg] : undefined;
  if (algorithm === undefined) throw new IdTokenError(`Signed with ${String(header.alg)}`);

  const candidateKeys = expected.keys.filter(
    (key) =>
      key.kty === algorithm.kty &&
      (header.kid === undefined || key.kid === header.kid) &&
      (key.use === undefined || key.use === 'sig') &&
      (key.alg === undefined || key.alg === header.alg),
  );
  if (candidateKeys.length === 0) throw new UnknownKeyError('No published key matches the token');

  const signingInput = Buffer.from(`${encodedHeader}.${encodedPayload}`);
  const signature = Buffer.from(encodedSignature, 'base64url');
  if (!candidateKeys.some((key) => isSignedBy(key, algorithm, signingInput, signature))) {
    throw new IdTokenError('The signature does not hold');
  }

  const claims = decodeSegment(encodedPayload) as Partial<IdClaims>;
  const nowSeconds = (expected.now ?? Date.now()) / 1000;
  const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (claims.iss !== expected.issuer) throw new IdTokenError('Issued by someone else');
  if (!audience.includes(expected.clientId)) throw new IdTokenError('Meant for another client');
  if (claims.azp !== undefined && claims.azp !== expected.clientId) {
    throw new IdTokenError('Meant for another client');
  }
  if (typeof claims.exp !== 'number' || claims.exp + CLOCK_SKEW_SECONDS < nowSeconds) {
    throw new IdTokenError('Expired');
  }
  if (typeof claims.iat === 'number' && claims.iat - CLOCK_SKEW_SECONDS > nowSeconds) {
    throw new IdTokenError('Issued in the future');
  }
  if (claims.nonce !== expected.nonce) throw new IdTokenError('Made for another sign-in');
  if (typeof claims.sub !== 'string' || claims.sub === '') throw new IdTokenError('Names no one');
  return claims as IdClaims;
};
