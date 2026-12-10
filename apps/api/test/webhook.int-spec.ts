import { commentBodyOf, type BoardId, type WorkspaceId } from '@moodynote/shared-types';
import { sql } from 'drizzle-orm';
import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import { WEBHOOK_QUEUE_KEY, WebhookCourier } from '../src/modules/webhook/webhook-courier';
import { signatureOf } from '../src/modules/webhook/webhook-message';
import {
  bearer,
  createTestContext,
  resetState,
  seedUser,
  signIn,
  TEST_PASSWORD,
  type TestContext,
} from './support';

const CARD = '01a03f32-0000-7000-8000-0000000000c1';

let context: TestContext;
let server: Server;
let courier: WebhookCourier;
let adminToken: string;
let workspace: WorkspaceId;
let board: BoardId;
let receiver: Server;
let receiverUrl: string;
const received: { headers: IncomingHttpHeaders; body: string }[] = [];

beforeAll(async () => {
  context = await createTestContext();
  server = context.app.getHttpServer() as Server;
  courier = context.app.get(WebhookCourier);
  courier.allow = () => true;
  receiver = createServer((incoming, answer) => {
    const chunks: Buffer[] = [];
    incoming.on('data', (chunk: Buffer) => chunks.push(chunk));
    incoming.on('end', () => {
      received.push({ headers: incoming.headers, body: Buffer.concat(chunks).toString('utf8') });
      answer.writeHead(204).end();
    });
  });
  await new Promise<void>((ready) => receiver.listen(0, '127.0.0.1', ready));
  receiverUrl = `http://127.0.0.1:${String((receiver.address() as AddressInfo).port)}/hook`;
});

afterAll(async () => {
  await new Promise<void>((closed) => receiver.close(() => closed()));
  await context?.app.close();
});

beforeEach(async () => {
  await resetState(context);
  await context.db.execute(sql`truncate table webhooks`);
  received.length = 0;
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

const makeWebhook = (format: 'json' | 'discord', events: string[] = ['comment.created']) =>
  request(server)
    .post(`/api/workspaces/${workspace}/webhooks`)
    .set(bearer(adminToken))
    .send({ name: 'Team', url: receiverUrl, format, events });

describe('webhooks', () => {
  it('are kept by owners, show only their host, and a JSON one its secret once', async () => {
    const made = await makeWebhook('json').expect(201);
    expect(made.body).toMatchObject({
      host: expect.stringMatching(/^127\.0\.0\.1:\d+$/) as unknown,
      format: 'json',
      state: 'active',
      secret: expect.any(String) as unknown,
    });

    const listed = await request(server)
      .get(`/api/workspaces/${workspace}/webhooks`)
      .set(bearer(adminToken))
      .expect(200);
    expect(JSON.stringify(listed.body)).not.toContain(made.body.secret as string);
    expect(JSON.stringify(listed.body)).not.toContain('/hook');

    await seedUser(context, 'editor@example.com');
    await request(server)
      .post(`/api/workspaces/${workspace}/members`)
      .set(bearer(adminToken))
      .send({ email: 'editor@example.com', role: 'editor' })
      .expect(201);
    const editor = await signIn(server, 'editor@example.com');
    await request(server)
      .get(`/api/workspaces/${workspace}/webhooks`)
      .set(bearer(editor))
      .expect(403);
  });

  it('send a signed event when a comment is written, and nothing while paused', async () => {
    const made = await makeWebhook('json').expect(201);

    await request(server)
      .post(`/api/boards/${board}/comments`)
      .set(bearer(adminToken))
      .send({ elementId: CARD, body: commentBodyOf('Too dark?'), parentCommentId: null })
      .expect(201);
    await courier.round();

    expect(received).toHaveLength(1);
    const [arrived] = received;
    expect(JSON.parse(arrived?.body ?? '')).toMatchObject({
      event: 'comment.created',
      board: { id: board },
      cardId: CARD,
      comment: { author: { name: 'Admin' }, text: 'Too dark?' },
    });
    expect(arrived?.headers['x-moodynote-signature']).toBe(
      signatureOf(made.body.secret as string, Buffer.from(arrived?.body ?? '')),
    );

    await request(server)
      .patch(`/api/workspaces/${workspace}/webhooks/${made.body.id as string}`)
      .set(bearer(adminToken))
      .send({ paused: true })
      .expect(200);
    await request(server)
      .post(`/api/boards/${board}/comments`)
      .set(bearer(adminToken))
      .send({ elementId: CARD, body: commentBodyOf('Lighter'), parentCommentId: null })
      .expect(201);
    await courier.round();
    expect(received).toHaveLength(1);
    expect(await context.redis.zcard(WEBHOOK_QUEUE_KEY)).toBe(0);
  });

  it('send a test message on demand and say what came back', async () => {
    const made = await makeWebhook('discord').expect(201);
    expect(made.body.secret).toBeNull();

    const tested = await request(server)
      .post(`/api/workspaces/${workspace}/webhooks/${made.body.id as string}/test`)
      .set(bearer(adminToken))
      .expect(200);

    expect(tested.body).toEqual({ delivered: true, detail: 'Answered 204' });
    expect(JSON.parse(received[0]?.body ?? '')).toMatchObject({
      content: expect.stringContaining('connected to **Art**') as unknown,
    });
  });

  it('pause themselves after five events in a row that never arrived', async () => {
    const made = await makeWebhook('json').expect(201);
    await context.db.execute(
      sql`update webhooks set failures = 4, url_sealed = 'v1.broken' where id = ${made.body.id as string}`,
    );

    await request(server)
      .post(`/api/boards/${board}/comments`)
      .set(bearer(adminToken))
      .send({ elementId: CARD, body: commentBodyOf('Anyone?'), parentCommentId: null })
      .expect(201);
    let now = Date.now();
    await courier.round(now);
    for (const minutes of [1, 3, 6, 10, 20]) {
      now += minutes * 60_000;
      await courier.round(now);
    }

    const listed = await request(server)
      .get(`/api/workspaces/${workspace}/webhooks`)
      .set(bearer(adminToken))
      .expect(200);
    expect(listed.body).toEqual([
      expect.objectContaining({ state: 'failing', lastError: expect.any(String) as unknown }),
    ]);

    await request(server)
      .patch(`/api/workspaces/${workspace}/webhooks/${made.body.id as string}`)
      .set(bearer(adminToken))
      .send({ paused: false })
      .expect(200)
      .expect((answer) => expect(answer.body.state).toBe('active'));
  });

  it('go with their workspace, and answer for none of another', async () => {
    const made = await makeWebhook('json').expect(201);
    const other = await request(server)
      .post('/api/workspaces')
      .set(bearer(adminToken))
      .send({ name: 'Other' })
      .expect(201);

    await request(server)
      .delete(`/api/workspaces/${other.body.id as string}/webhooks/${made.body.id as string}`)
      .set(bearer(adminToken))
      .expect(404);
    await request(server)
      .delete(`/api/workspaces/${workspace}/webhooks/${made.body.id as string}`)
      .set(bearer(adminToken))
      .expect(204);
  });
});
