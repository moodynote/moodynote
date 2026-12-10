import { type BoardId, type WorkspaceId } from '@moodynote/shared-types';
import { sql } from 'drizzle-orm';
import type { Server } from 'node:http';
import request from 'supertest';
import { NotificationEmailer } from '../src/modules/notification/notification-emailer';
import {
  bearer,
  createTestContext,
  resetState,
  seedUser,
  sentMail,
  signIn,
  TEST_PASSWORD,
  type TestContext,
} from './support';

const CARD = '01a03f32-0000-7000-8000-0000000000c1';
const SMTP = {
  host: 'smtp.example.com',
  port: 587,
  secure: false,
  username: 'mailer',
  password: 'the-smtp-password',
  fromAddress: 'moody@example.com',
};

let context: TestContext;
let server: Server;
let adminToken: string;
let workspace: WorkspaceId;
let board: BoardId;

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
  const created = await request(server)
    .post('/api/workspaces')
    .set(bearer(adminToken))
    .send({ name: 'Art' })
    .expect(201);
  workspace = created.body.id as WorkspaceId;
  board = created.body.rootBoardId as BoardId;
});

const admin = () => bearer(adminToken);

const addMember = async (email: string, role: string) => {
  const id = await seedUser(context, email);
  await request(server)
    .post(`/api/workspaces/${workspace}/members`)
    .set(admin())
    .send({ email, role })
    .expect(201);
  return { id, token: await signIn(server, email) };
};

describe('the mail server', () => {
  it('is set up by an owner, keeps its password sealed, and sends a test to the admin', async () => {
    expect((await request(server).get('/api/instance/smtp').set(admin()).expect(200)).body).toEqual(
      { settings: null },
    );

    const configured = await request(server)
      .put('/api/instance/smtp')
      .set(admin())
      .send(SMTP)
      .expect(200);
    expect(configured.body).toEqual({
      host: 'smtp.example.com',
      port: 587,
      secure: false,
      username: 'mailer',
      hasPassword: true,
      fromAddress: 'moody@example.com',
    });
    const [stored] = await context.db.execute<{ config: string }>(
      sql`select smtp_config::text as config from instance_settings`,
    );
    expect(stored?.config).not.toContain('the-smtp-password');

    const { password: _kept, ...withoutPassword } = SMTP;
    const changed = await request(server)
      .put('/api/instance/smtp')
      .set(admin())
      .send({ ...withoutPassword, port: 465, secure: true })
      .expect(200);
    expect(changed.body).toMatchObject({ port: 465, secure: true, hasPassword: true });

    const tested = await request(server).post('/api/instance/smtp/test').set(admin()).expect(200);
    expect(tested.body).toEqual({ sentTo: 'admin@example.com', error: null });
    expect(sentMail).toHaveLength(1);
    expect(sentMail[0]).toMatchObject({
      to: 'admin@example.com',
      from: '"Studio" <moody@example.com>',
      server: 'smtp.example.com:465',
    });

    await request(server).delete('/api/instance/smtp').set(admin()).expect(204);
    expect((await request(server).get('/api/instance/smtp').set(admin()).expect(200)).body).toEqual(
      { settings: null },
    );
  });

  it('is nobody else’s to read or change', async () => {
    const someone = await addMember('someone@example.com', 'editor');

    await request(server).get('/api/instance/smtp').set(bearer(someone.token)).expect(403);
    await request(server)
      .put('/api/instance/smtp')
      .set(bearer(someone.token))
      .send(SMTP)
      .expect(403);
  });
});

describe('notification preferences', () => {
  it('start in the bell and off by email, and say whether email can go at all', async () => {
    const ada = await addMember('ada@example.com', 'viewer');

    const before = await request(server)
      .get('/api/notifications/preferences')
      .set(bearer(ada.token))
      .expect(200);
    expect(before.body).toEqual({
      items: [
        { kind: 'mention', email: 'off' },
        { kind: 'comment', email: 'off' },
        { kind: 'workspace', email: 'off' },
      ],
      timeZone: null,
      emailAvailable: false,
    });

    await request(server).put('/api/instance/smtp').set(admin()).send(SMTP).expect(200);
    const saved = await request(server)
      .put('/api/notifications/preferences')
      .set(bearer(ada.token))
      .send({
        items: [{ kind: 'mention', email: 'digest' }],
        timeZone: 'Europe/Rome',
      })
      .expect(200);
    expect(saved.body).toMatchObject({
      items: [
        { kind: 'mention', email: 'digest' },
        { kind: 'comment', email: 'off' },
        { kind: 'workspace', email: 'off' },
      ],
      timeZone: 'Europe/Rome',
      emailAvailable: true,
    });

    await request(server)
      .put('/api/notifications/preferences')
      .set(bearer(ada.token))
      .send({ items: [{ kind: 'mention', email: 'off' }], timeZone: 'Mars/Base' })
      .expect(400);
  });
});

describe('a round of email', () => {
  it('sends a mention five minutes on to whoever wants it at once, and only once', async () => {
    await request(server).put('/api/instance/smtp').set(admin()).send(SMTP).expect(200);
    const ada = await addMember('ada@example.com', 'viewer');
    await request(server)
      .put('/api/notifications/preferences')
      .set(bearer(ada.token))
      .send({ items: [{ kind: 'mention', email: 'immediate' }], timeZone: 'UTC' })
      .expect(200);

    await request(server)
      .post(`/api/boards/${board}/comments`)
      .set(admin())
      .send({
        elementId: CARD,
        body: {
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              content: [
                { type: 'text', text: 'Look ' },
                {
                  type: 'mention',
                  attrs: { id: ada.id, label: 'Ada', mentionSuggestionChar: '@' },
                },
              ],
            },
          ],
        },
      })
      .expect(201);

    const emailer = context.app.get(NotificationEmailer);
    await emailer.round(new Date());
    expect(sentMail).toEqual([]);

    const later = new Date(Date.now() + 6 * 60_000);
    await emailer.round(later);
    await emailer.round(later);
    expect(sentMail).toHaveLength(1);
    expect(sentMail[0]).toMatchObject({
      to: 'ada@example.com',
      subject: 'Admin mentioned you in a comment',
    });
    expect(String(sentMail[0]?.text)).toContain(
      `/w/${workspace}/b/${board}?focus=${CARD}&comments=1`,
    );
  });
});
