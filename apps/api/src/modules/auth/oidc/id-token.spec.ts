import { generateKeyPairSync, type KeyObject } from 'node:crypto';
import { signToken } from '../../../../test/oidc-provider';
import { IdTokenError, UnknownKeyError, verifyIdToken, type PublishedKey } from './id-token';

const ISSUER = 'https://id.example.com';
const CLIENT_ID = 'moodynote';
const NONCE = 'the-nonce';
const NOW = Date.UTC(2026, 11, 5, 12, 0, 0);

const rsa = generateKeyPairSync('rsa', { modulusLength: 2048 });
const ec = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const ed = generateKeyPairSync('ed25519');

const toPublishedKey = (key: KeyObject, kid: string): PublishedKey => ({
  ...key.export({ format: 'jwk' }),
  kid,
  use: 'sig',
});
const KEYS = [
  toPublishedKey(rsa.publicKey, 'rsa'),
  toPublishedKey(ec.publicKey, 'ec'),
  toPublishedKey(ed.publicKey, 'ed'),
];

const claims = (overrides: Record<string, unknown> = {}) => ({
  iss: ISSUER,
  sub: 'person-1',
  aud: CLIENT_ID,
  iat: NOW / 1000,
  exp: NOW / 1000 + 300,
  nonce: NONCE,
  email: 'ada@example.com',
  ...overrides,
});

const check = (token: string, keys = KEYS) =>
  verifyIdToken(token, { keys, issuer: ISSUER, clientId: CLIENT_ID, nonce: NONCE, now: NOW });

describe('an ID token', () => {
  it('reads when signed with RS256, ES256 or EdDSA by a published key', () => {
    expect(check(signToken(rsa.privateKey, { alg: 'RS256', kid: 'rsa' }, claims())).sub).toBe(
      'person-1',
    );
    expect(check(signToken(ec.privateKey, { alg: 'ES256', kid: 'ec' }, claims())).sub).toBe(
      'person-1',
    );
    expect(check(signToken(ed.privateKey, { alg: 'EdDSA', kid: 'ed' }, claims())).sub).toBe(
      'person-1',
    );
  });

  it('is refused when signed by a key the provider does not publish', () => {
    const stranger = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
    expect(() => check(signToken(stranger, { alg: 'RS256', kid: 'rsa' }, claims()))).toThrow(
      'The signature does not hold',
    );
  });

  it('asks for the keys again when it names one not published', () => {
    expect(() => check(signToken(rsa.privateKey, { alg: 'RS256', kid: 'new' }, claims()))).toThrow(
      UnknownKeyError,
    );
  });

  it('is refused unsigned, or signed with a shared secret', () => {
    const body = Buffer.from(JSON.stringify(claims())).toString('base64url');
    const unsignedToken = `${Buffer.from('{"alg":"none"}').toString('base64url')}.${body}.`;
    const hs256Token = `${Buffer.from('{"alg":"HS256"}').toString('base64url')}.${body}.c2ln`;
    expect(() => check(unsignedToken)).toThrow('Signed with none');
    expect(() => check(hs256Token)).toThrow('Signed with HS256');
  });

  it('is refused from another issuer, for another client, expired, or for another sign-in', () => {
    const signed = (overrides: Record<string, unknown>) =>
      signToken(rsa.privateKey, { alg: 'RS256', kid: 'rsa' }, claims(overrides));
    expect(() => check(signed({ iss: 'https://evil.example.com' }))).toThrow(IdTokenError);
    expect(() => check(signed({ aud: 'someone-else' }))).toThrow('Meant for another client');
    expect(() => check(signed({ aud: [CLIENT_ID, 'other'], azp: 'other' }))).toThrow(
      'Meant for another client',
    );
    expect(() => check(signed({ exp: NOW / 1000 - 600 }))).toThrow('Expired');
    expect(() => check(signed({ nonce: 'another' }))).toThrow('Made for another sign-in');
    expect(() => check(signed({ sub: '' }))).toThrow('Names no one');
  });

  it('allows a provider clock a little off', () => {
    const late = signToken(
      rsa.privateKey,
      { alg: 'RS256', kid: 'rsa' },
      claims({ exp: NOW / 1000 - 60, iat: NOW / 1000 + 60 }),
    );
    expect(check(late).sub).toBe('person-1');
  });
});
