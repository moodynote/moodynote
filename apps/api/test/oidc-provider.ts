import { createHash, generateKeyPairSync, randomBytes, sign, type KeyObject } from 'node:crypto';
import { createServer, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';

export type Person = {
  sub: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  given_name?: string;
  family_name?: string;
};

export const CLIENT_ID = 'moodynote-test';
export const CLIENT_SECRET = 'a-client-secret';

export const signToken = (
  key: KeyObject,
  header: Record<string, unknown>,
  claims: Record<string, unknown>,
): string => {
  const encode = (value: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  const signingInput = `${encode(header)}.${encode(claims)}`;
  const algorithm = header.alg;
  const signature =
    algorithm === 'ES256'
      ? sign('sha256', Buffer.from(signingInput), { key, dsaEncoding: 'ieee-p1363' })
      : algorithm === 'EdDSA'
        ? sign(null, Buffer.from(signingInput), key)
        : sign('sha256', Buffer.from(signingInput), key);
  return `${signingInput}.${signature.toString('base64url')}`;
};

export type FakeProvider = {
  issuer: string;
  person: Person;
  signsNextWithUnpublishedKey: boolean;
  omitsProfileFromIdTokens: boolean;
  close: () => Promise<void>;
};

export const startFakeProvider = async (): Promise<FakeProvider> => {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const unpublishedKey = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
  const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1', use: 'sig', alg: 'RS256' };
  const codes = new Map<string, { nonce: string; challenge: string; redirectUri: string }>();
  const accessTokens = new Map<string, Person>();

  const provider: FakeProvider = {
    issuer: '',
    person: { sub: 'person-1', email: 'ada@example.com', email_verified: true, name: 'Ada' },
    signsNextWithUnpublishedKey: false,
    omitsProfileFromIdTokens: false,
    close: () => new Promise<void>((closed) => server.close(() => closed())),
  };

  const sendJson = (response: ServerResponse, status: number, body: unknown) => {
    response.writeHead(status, { 'content-type': 'application/json' });
    response.end(JSON.stringify(body));
  };

  const server: Server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', provider.issuer);
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      if (url.pathname === '/.well-known/openid-configuration') {
        sendJson(response, 200, {
          issuer: provider.issuer,
          authorization_endpoint: `${provider.issuer}/authorize`,
          token_endpoint: `${provider.issuer}/token`,
          jwks_uri: `${provider.issuer}/jwks`,
          userinfo_endpoint: `${provider.issuer}/userinfo`,
          token_endpoint_auth_methods_supported: ['client_secret_basic'],
          code_challenge_methods_supported: ['S256'],
        });
        return;
      }
      if (url.pathname === '/jwks') {
        sendJson(response, 200, { keys: [jwk] });
        return;
      }
      if (url.pathname === '/authorize') {
        const code = randomBytes(16).toString('hex');
        const redirectUri = url.searchParams.get('redirect_uri') ?? '';
        codes.set(code, {
          nonce: url.searchParams.get('nonce') ?? '',
          challenge: url.searchParams.get('code_challenge') ?? '',
          redirectUri,
        });
        const callbackUrl = new URL(redirectUri);
        callbackUrl.searchParams.set('code', code);
        callbackUrl.searchParams.set('state', url.searchParams.get('state') ?? '');
        response.writeHead(302, { location: callbackUrl.toString() });
        response.end();
        return;
      }
      if (url.pathname === '/token' && request.method === 'POST') {
        const form = new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
        const expectedAuth = `Basic ${Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString('base64')}`;
        const issuedCode = codes.get(form.get('code') ?? '');
        const verifier = form.get('code_verifier') ?? '';
        const challenge = createHash('sha256').update(verifier).digest('base64url');
        if (
          request.headers.authorization !== expectedAuth ||
          issuedCode?.challenge !== challenge ||
          issuedCode.redirectUri !== form.get('redirect_uri')
        ) {
          sendJson(response, 400, { error: 'invalid_grant' });
          return;
        }
        codes.delete(form.get('code') ?? '');
        const now = Math.floor(Date.now() / 1000);
        const { sub } = provider.person;
        const { email, email_verified, name, given_name, family_name } =
          provider.omitsProfileFromIdTokens ? ({} as Partial<Person>) : provider.person;
        const idToken = signToken(
          provider.signsNextWithUnpublishedKey ? unpublishedKey : privateKey,
          { alg: 'RS256', kid: 'k1', typ: 'JWT' },
          {
            iss: provider.issuer,
            sub,
            aud: CLIENT_ID,
            iat: now,
            exp: now + 300,
            nonce: issuedCode.nonce,
            ...(email === undefined ? {} : { email }),
            ...(email_verified === undefined ? {} : { email_verified }),
            ...(name === undefined ? {} : { name }),
            ...(given_name === undefined ? {} : { given_name }),
            ...(family_name === undefined ? {} : { family_name }),
          },
        );
        provider.signsNextWithUnpublishedKey = false;
        const accessToken = randomBytes(16).toString('hex');
        accessTokens.set(accessToken, provider.person);
        sendJson(response, 200, {
          id_token: idToken,
          access_token: accessToken,
          token_type: 'Bearer',
        });
        return;
      }
      if (url.pathname === '/userinfo') {
        const person = accessTokens.get(
          (request.headers.authorization ?? '').replace(/^Bearer /, ''),
        );
        if (person === undefined) sendJson(response, 401, { error: 'invalid_token' });
        else sendJson(response, 200, person);
        return;
      }
      sendJson(response, 404, { error: 'not_found' });
    });
  });

  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  provider.issuer = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  return provider;
};
