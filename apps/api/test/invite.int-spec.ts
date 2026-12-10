import { sql } from 'drizzle-orm';
import type { Server } from 'node:http';
import request from 'supertest';
import { REFRESH_COOKIE_NAME } from '../src/modules/auth/refresh-cookie';
import {
  bearer,
  createTestContext,
  findSetCookie,
  resetState,
  seedUser,
  sentMail,
  signIn,
  TEST_PASSWORD,
  type TestContext,
} from './support';

const SMTP = {
  host: 'smtp.example.com',
  port: 587,
  secure: false,
  username: null,
  fromAddress: 'moody@example.com',
};

let context: TestContext;
let server: Server;
let adminToken: string;

beforeAll(async () => {
  context = await createTestContext();
  server = context.app.getHttpServer() as Server;
});

afterAll(async () => {
  await context?.app.close();
});

beforeEach(async () => {
  await resetState(context);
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

const admin = () => bearer(adminToken);

const invite = async (email: string, globalRole = 'member') => {
  const { body } = await request(server)
    .post('/api/invites')
    .set(admin())
    .send({ email, globalRole })
    .expect(201);
  return body as {
    invite: { id: string; email: string; globalRole: string };
    link: string;
    delivery: string;
  };
};

const tokenOf = (link: string): string => link.slice(link.lastIndexOf('/') + 1);

const ACCEPT = { password: TEST_PASSWORD, displayName: 'Ada' };

describe('an invite', () => {
  it('gives an address with no account a link that makes one, registration closed', async () => {
    const sent = await invite('Ada@Example.com', 'owner');
    expect(sent.delivery).toBe('unavailable');
    expect(sent.link).toMatch(/\/invite\/[A-Za-z0-9_-]{43}$/);
    expect(sent.invite).toMatchObject({ email: 'ada@example.com', globalRole: 'owner' });

    const listed = await request(server).get('/api/invites').set(admin()).expect(200);
    expect(listed.body.invites).toEqual([
      {
        id: sent.invite.id,
        email: 'ada@example.com',
        globalRole: 'owner',
        invitedBy: 'Admin',
        workspace: null,
        expiresAt: expect.any(String),
      },
    ]);

    const token = tokenOf(sent.link);
    const [stored] = await context.db.execute<{ token_hash: string }>(
      sql`select token_hash from invites`,
    );
    expect(stored?.token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(stored?.token_hash).not.toBe(token);

    const preview = await request(server).get(`/api/auth/invites/${token}`).expect(200);
    expect(preview.body).toEqual({
      email: 'ada@example.com',
      invitedBy: 'Admin',
      expiresAt: expect.any(String),
    });

    const accepted = await request(server)
      .post(`/api/auth/invites/${token}/accept`)
      .send(ACCEPT)
      .expect(201);
    expect(accepted.body.user).toMatchObject({
      email: 'ada@example.com',
      displayName: 'Ada',
      globalRole: 'owner',
    });
    expect(findSetCookie(accepted.headers, REFRESH_COOKIE_NAME)).toBeDefined();
    await signIn(server, 'ada@example.com');

    expect((await request(server).get('/api/invites').set(admin()).expect(200)).body).toEqual({
      invites: [],
    });

    const again = await request(server).get(`/api/auth/invites/${token}`).expect(409);
    expect(again.body.error.code).toBe('EMAIL_ALREADY_REGISTERED');
    await request(server).post(`/api/auth/invites/${token}/accept`).send(ACCEPT).expect(409);
  });

  it('brings its person into a workspace, as what it says', async () => {
    const made = await request(server)
      .post('/api/workspaces')
      .set(admin())
      .send({ name: 'Concept art' })
      .expect(201);
    const workspace = made.body.id as string;

    const { body: sent } = await request(server)
      .post('/api/invites')
      .set(admin())
      .send({ email: 'ada@example.com', workspace: { id: workspace, role: 'editor' } })
      .expect(201);
    expect(sent.invite).toMatchObject({
      globalRole: 'member',
      workspace: { id: workspace, role: 'editor', name: 'Concept art' },
    });

    await request(server)
      .post(`/api/auth/invites/${tokenOf(sent.link as string)}/accept`)
      .send(ACCEPT)
      .expect(201);
    const ada = await signIn(server, 'ada@example.com');
    const { body: reachable } = await request(server)
      .get('/api/workspaces')
      .set(bearer(ada))
      .expect(200);
    expect(reachable).toEqual([expect.objectContaining({ id: workspace, role: 'editor' })]);
  });

  it('is refused into a workspace its sender does not own, or one that is not there', async () => {
    const made = await request(server)
      .post('/api/workspaces')
      .set(admin())
      .send({ name: 'Concept art' })
      .expect(201);
    await seedUser(context, 'owner@example.com', 'owner');
    const owner = await signIn(server, 'owner@example.com');

    await request(server)
      .post('/api/invites')
      .set(bearer(owner))
      .send({ email: 'ada@example.com', workspace: { id: made.body.id, role: 'viewer' } })
      .expect(404);
    await request(server)
      .post('/api/invites')
      .set(admin())
      .send({
        email: 'ada@example.com',
        workspace: { id: '01a03f32-0000-7000-8000-0000000000c9', role: 'viewer' },
      })
      .expect(404);
    expect((await request(server).get('/api/invites').set(admin()).expect(200)).body).toEqual({
      invites: [],
    });
  });

  it('is emailed when a mail server is set up', async () => {
    await request(server).put('/api/instance/smtp').set(admin()).send(SMTP).expect(200);

    const sent = await invite('ada@example.com');

    expect(sent.delivery).toBe('sent');
    expect(sentMail).toHaveLength(1);
    expect(sentMail[0]).toMatchObject({
      to: 'ada@example.com',
      subject: 'Admin invited you to Studio',
      from: '"Studio" <moody@example.com>',
    });
    expect(sentMail[0]?.text).toContain(sent.link);
  });

  it('sent again ends the link before it, and revoked ends its own', async () => {
    const first = await invite('ada@example.com');

    const resent = await request(server)
      .post(`/api/invites/${first.invite.id}/resend`)
      .set(admin())
      .expect(200);
    const second = resent.body as { link: string };
    const gone = await request(server)
      .get(`/api/auth/invites/${tokenOf(first.link)}`)
      .expect(404);
    expect(gone.body.error.code).toBe('INVITE_NOT_FOUND');
    await request(server)
      .get(`/api/auth/invites/${tokenOf(second.link)}`)
      .expect(200);

    const third = await invite('ada@example.com', 'owner');
    expect(third.invite.id).toBe(first.invite.id);
    await request(server)
      .get(`/api/auth/invites/${tokenOf(second.link)}`)
      .expect(404);

    await request(server).delete(`/api/invites/${first.invite.id}`).set(admin()).expect(204);
    await request(server)
      .get(`/api/auth/invites/${tokenOf(third.link)}`)
      .expect(404);
    await request(server)
      .post(`/api/auth/invites/${tokenOf(third.link)}/accept`)
      .send(ACCEPT)
      .expect(404);
    expect((await request(server).get('/api/invites').set(admin()).expect(200)).body).toEqual({
      invites: [],
    });
  });

  it('says it ran out, and makes nothing then', async () => {
    const sent = await invite('ada@example.com');
    await context.db.execute(sql`update invites set expires_at = now() - interval '1 minute'`);

    const preview = await request(server)
      .get(`/api/auth/invites/${tokenOf(sent.link)}`)
      .expect(410);
    expect(preview.body.error.code).toBe('INVITE_EXPIRED');
    await request(server)
      .post(`/api/auth/invites/${tokenOf(sent.link)}/accept`)
      .send(ACCEPT)
      .expect(410);

    const listed = await request(server).get('/api/invites').set(admin()).expect(200);
    expect(listed.body.invites).toHaveLength(1);
  });

  it('gives the role it was changed to', async () => {
    const sent = await invite('ada@example.com', 'owner');

    const changed = await request(server)
      .patch(`/api/invites/${sent.invite.id}`)
      .set(admin())
      .send({ globalRole: 'member' })
      .expect(200);
    expect(changed.body.globalRole).toBe('member');

    const accepted = await request(server)
      .post(`/api/auth/invites/${tokenOf(sent.link)}/accept`)
      .send(ACCEPT)
      .expect(201);
    expect(accepted.body.user.globalRole).toBe('member');
  });

  it('is not for an address that has an account, and leaves the list when one is made', async () => {
    await seedUser(context, 'bo@example.com');
    const refused = await request(server)
      .post('/api/invites')
      .set(admin())
      .send({ email: 'bo@example.com' })
      .expect(409);
    expect(refused.body.error.code).toBe('EMAIL_ALREADY_REGISTERED');

    const sent = await invite('ada@example.com');
    await seedUser(context, 'ada@example.com');
    expect((await request(server).get('/api/invites').set(admin()).expect(200)).body).toEqual({
      invites: [],
    });
    await request(server)
      .get(`/api/auth/invites/${tokenOf(sent.link)}`)
      .expect(409);
  });

  it('asks for a real password, as registering does', async () => {
    const sent = await invite('ada@example.com');

    const refused = await request(server)
      .post(`/api/auth/invites/${tokenOf(sent.link)}/accept`)
      .send({ password: 'short', displayName: 'Ada' })
      .expect(400);
    expect(refused.body.error.code).toBe('VALIDATION_FAILED');
    await request(server)
      .get(`/api/auth/invites/${tokenOf(sent.link)}`)
      .expect(200);
  });

  it('is sent by an administrator, a global owner included, and nobody else', async () => {
    await seedUser(context, 'member@example.com');
    await seedUser(context, 'owner@example.com', 'owner');
    const member = await signIn(server, 'member@example.com');
    const owner = await signIn(server, 'owner@example.com');

    await request(server)
      .post('/api/invites')
      .set(bearer(member))
      .send({ email: 'ada@example.com' })
      .expect(403);
    await request(server).get('/api/invites').set(bearer(member)).expect(403);
    await request(server)
      .post('/api/invites')
      .set(bearer(owner))
      .send({ email: 'ada@example.com' })
      .expect(201);
  });

  it('answers a link of the wrong shape as one never issued', async () => {
    const answer = await request(server).get('/api/auth/invites/not-a-token').expect(404);
    expect(answer.body.error.code).toBe('INVITE_NOT_FOUND');
  });
});
