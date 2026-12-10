import type { Server } from 'node:http';
import request from 'supertest';
import { REFRESH_COOKIE_NAME } from '../src/modules/auth/refresh-cookie';
import { CLIENT_ID, CLIENT_SECRET, startFakeProvider, type FakeProvider } from './oidc-provider';
import {
  bearer,
  cookieValue,
  createTestContext,
  findSetCookie,
  resetState,
  seedUser,
  signIn,
  TEST_PASSWORD,
  type TestContext,
} from './support';

let context: TestContext;
let server: Server;
let provider: FakeProvider;
let adminToken: string;
const origin = (process.env.PUBLIC_URL ?? '').replace(/\/+$/, '');

beforeAll(async () => {
  context = await createTestContext();
  server = context.app.getHttpServer() as Server;
  provider = await startFakeProvider();
});

afterAll(async () => {
  await provider.close();
  await context?.app.close();
});

beforeEach(async () => {
  await resetState(context);
  provider.person = {
    sub: 'person-1',
    email: 'ada@example.com',
    email_verified: true,
    name: 'Ada',
  };
  provider.signsNextWithUnpublishedKey = false;
  const bootstrap = await request(server)
    .post('/api/auth/bootstrap')
    .send({
      email: 'admin@example.com',
      password: TEST_PASSWORD,
      displayName: 'Admin',
      instanceName: 'Studio',
    })
    .expect(201);
  adminToken = bootstrap.body.accessToken as string;
});

const setUpProvider = (overrides: Record<string, unknown> = {}) =>
  request(server)
    .put('/api/instance/oidc')
    .set(bearer(adminToken))
    .send({
      enabled: true,
      providerName: 'Team',
      issuerUrl: provider.issuer,
      clientId: CLIENT_ID,
      clientSecret: CLIENT_SECRET,
      ...overrides,
    });

const signInThroughProvider = async (next = '/w/somewhere') => {
  const started = await request(server).get('/api/auth/oidc/start').query({ next }).expect(302);
  const toProvider = String(started.headers.location);
  if (!toProvider.startsWith(provider.issuer)) return { location: toProvider, refresh: null };
  const atProvider = await fetch(toProvider, { redirect: 'manual' });
  const callbackUrl = new URL(atProvider.headers.get('location') ?? '');
  expect(`${callbackUrl.origin}${callbackUrl.pathname}`).toBe(`${origin}/api/auth/oidc/callback`);
  const returned = await request(server)
    .get(`/api/auth/oidc/callback${callbackUrl.search}`)
    .expect(302);
  const cookie = findSetCookie(returned.headers, REFRESH_COOKIE_NAME);
  return {
    location: String(returned.headers.location),
    refresh: cookie === undefined ? null : cookieValue(cookie),
  };
};

const refreshSession = async (refreshCookie: string | null) => {
  if (refreshCookie === null) throw new Error('No refresh cookie was set');
  const response = await request(server)
    .post('/api/auth/refresh')
    .set('Cookie', `${REFRESH_COOKIE_NAME}=${refreshCookie}`)
    .expect(200);
  return response.body as {
    accessToken: string;
    user: { id: string; email: string; globalRole: string; hasPassword: boolean };
  };
};

describe('an administrator setting up the provider', () => {
  it('keeps the client secret sealed, and keeps it when a change leaves it out', async () => {
    await request(server)
      .put('/api/instance/oidc')
      .set(bearer(adminToken))
      .send({
        enabled: false,
        providerName: 'Team',
        issuerUrl: provider.issuer,
        clientId: CLIENT_ID,
      })
      .expect(400);

    const saved = await setUpProvider({ enabled: false }).expect(200);
    expect(saved.body.settings).toEqual({
      enabled: false,
      providerName: 'Team',
      issuerUrl: provider.issuer,
      clientId: CLIENT_ID,
      hasClientSecret: true,
    });
    expect(saved.body.redirectUrl).toBe(`${origin}/api/auth/oidc/callback`);
    expect(JSON.stringify(saved.body)).not.toContain(CLIENT_SECRET);

    await setUpProvider({ clientSecret: undefined }).expect(200);
    const read = await request(server)
      .get('/api/instance/oidc')
      .set(bearer(adminToken))
      .expect(200);
    expect(read.body.settings).toMatchObject({ enabled: true, hasClientSecret: true });
    expect((await signInThroughProvider()).location).toBe(`${origin}/w/somewhere`);

    await request(server).delete('/api/instance/oidc').set(bearer(adminToken)).expect(204);
    const gone = await request(server)
      .get('/api/instance/oidc')
      .set(bearer(adminToken))
      .expect(200);
    expect(gone.body.settings).toBeNull();
  });

  it('checks the address before saving it', async () => {
    const found = await request(server)
      .post('/api/instance/oidc/check')
      .set(bearer(adminToken))
      .send({ issuerUrl: provider.issuer })
      .expect(200);
    expect(found.body).toEqual({ found: true, detail: `Found ${provider.issuer}` });

    const wrong = await request(server)
      .post('/api/instance/oidc/check')
      .set(bearer(adminToken))
      .send({ issuerUrl: `${provider.issuer}/nowhere` })
      .expect(200);
    expect(wrong.body.found).toBe(false);
  });

  it('is for administrators only', async () => {
    await seedUser(context, 'bob@example.com');
    const bob = await signIn(server, 'bob@example.com');
    await request(server).get('/api/instance/oidc').set(bearer(bob)).expect(403);
    await setUpProvider().set(bearer(bob)).expect(403);
  });
});

describe('signing in through the provider', () => {
  it('brings a newcomer back signed in as a Member with no password, to the page they wanted', async () => {
    await setUpProvider().expect(200);
    const capabilities = await request(server).get('/api/auth/capabilities').expect(200);
    expect(capabilities.body).toMatchObject({ oidcEnabled: true, oidcProviderName: 'Team' });

    const { location, refresh } = await signInThroughProvider('/w/1/b/2');

    expect(location).toBe(`${origin}/w/1/b/2`);
    const { user } = await refreshSession(refresh);
    expect(user).toMatchObject({
      email: 'ada@example.com',
      globalRole: 'member',
      hasPassword: false,
    });
  });

  it("links the account that holds the provider's verified address", async () => {
    await setUpProvider().expect(200);
    const ada = await seedUser(context, 'ada@example.com');

    const { user } = await refreshSession((await signInThroughProvider()).refresh);

    expect(user).toMatchObject({ id: ada, hasPassword: true });
  });

  it('sends the person back to the sign-in page saying why it did not sign them in', async () => {
    await setUpProvider().expect(200);
    await seedUser(context, 'ada@example.com');

    provider.person = { ...provider.person, email_verified: false };
    expect(await signInThroughProvider()).toEqual({
      location: `${origin}/login?oidc=unverified`,
      refresh: null,
    });

    provider.person = { ...provider.person, email_verified: true };
    provider.signsNextWithUnpublishedKey = true;
    expect(await signInThroughProvider()).toEqual({
      location: `${origin}/login?oidc=unavailable`,
      refresh: null,
    });

    await setUpProvider({ enabled: false }).expect(200);
    expect(await signInThroughProvider()).toEqual({
      location: `${origin}/login?oidc=unavailable`,
      refresh: null,
    });
  });

  it('lets a person with no password delete their account by writing their email', async () => {
    await setUpProvider().expect(200);
    const { accessToken } = await refreshSession((await signInThroughProvider()).refresh);

    await request(server)
      .delete('/api/auth/me')
      .set(bearer(accessToken))
      .send({ password: 'anything-at-all-long' })
      .expect(400);
    await request(server)
      .delete('/api/auth/me')
      .set(bearer(accessToken))
      .send({ email: 'ada@example.com' })
      .expect(204);
  });
});

describe('a password beside the provider', () => {
  it('still signs in whoever has one, and the provider signs in the same person', async () => {
    await setUpProvider().expect(200);
    await seedUser(context, 'bob@example.com');

    await signIn(server, 'bob@example.com');

    provider.person = { sub: 'bob', email: 'bob@example.com', email_verified: true };
    const { user } = await refreshSession((await signInThroughProvider()).refresh);
    expect(user.email).toBe('bob@example.com');
  });
});
