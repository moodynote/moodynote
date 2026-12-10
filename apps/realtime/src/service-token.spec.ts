import { sign, verify, type JwtPayload } from 'jsonwebtoken';
import { describe, expect, it } from 'vitest';
import { createApiTokenCheck, createServiceTokenSigner, SERVICE_AUDIENCE } from './service-token';

const SECRET = 'a-test-secret-long-enough-to-pass-the-schema';

describe('the service token', () => {
  it('names this service, for the service audience, and expires', () => {
    const token = createServiceTokenSigner(SECRET)();

    const claims = verify(token, SECRET, { audience: SERVICE_AUDIENCE }) as JwtPayload;

    expect(claims.sub).toBe('realtime');
    expect(claims.exp! - claims.iat!).toBe(60);
  });

  it('is refused for any other audience, which is what keeps it off the user routes', () => {
    const token = createServiceTokenSigner(SECRET)();

    expect(() => verify(token, SECRET, { audience: 'access' })).toThrow();
    expect(() => verify(token, `${SECRET}-other`, { audience: SERVICE_AUDIENCE })).toThrow();
  });
});

describe("the API's token", () => {
  const signToken = (claims: object, audience = SERVICE_AUDIENCE, secret = SECRET) =>
    sign(claims, secret, { audience, expiresIn: 60 });
  const accepts = createApiTokenCheck(SECRET);

  it('is taken from the API, for the service audience', () => {
    expect(accepts(signToken({ sub: 'api' }))).toBe(true);
  });

  it("is not this service's own, though it carries the same audience", () => {
    expect(accepts(createServiceTokenSigner(SECRET)())).toBe(false);
  });

  it("is not a person's, nor signed with anything else", () => {
    expect(accepts(signToken({ sub: 'api' }, 'access'))).toBe(false);
    expect(accepts(signToken({ sub: 'api' }, SERVICE_AUDIENCE, `${SECRET}-other`))).toBe(false);
    expect(accepts('not a token at all')).toBe(false);
  });
});
