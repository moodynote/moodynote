import type { BoardId, WorkspaceId } from '@moodynote/shared-types';
import { sql } from 'drizzle-orm';
import type { Server } from 'node:http';
import request from 'supertest';
import { bearer, createTestContext, resetState, TEST_PASSWORD, type TestContext } from './support';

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
  await context.db.execute(sql`truncate table api_keys`);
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

const makeKey = async (scope: 'read' | 'write'): Promise<{ id: string; secret: string }> => {
  const { body } = await request(server)
    .post('/api/auth/me/api-keys')
    .set(bearer(adminToken))
    .send({ name: `A ${scope} key`, scope })
    .expect(201);
  return body as { id: string; secret: string };
};

describe('an API key', () => {
  it('reads as its person, and is shown once', async () => {
    const key = await makeKey('read');
    expect(key.secret).toMatch(/^mnk_[A-Za-z0-9_-]{43}$/);

    const listed = await request(server)
      .get('/api/auth/me/api-keys')
      .set(bearer(adminToken))
      .expect(200);
    expect(listed.body).toEqual([expect.objectContaining({ id: key.id, scope: 'read' })]);
    expect(JSON.stringify(listed.body)).not.toContain(key.secret);

    await request(server).get(`/api/workspaces/${workspace}`).set(bearer(key.secret)).expect(200);
    const cards = await request(server)
      .get(`/api/boards/${board}/cards`)
      .set(bearer(key.secret))
      .expect(200);
    expect(Array.isArray(cards.body)).toBe(true);
  });

  it('changes nothing when it may only read, and what its person may when it may write', async () => {
    const reader = await makeKey('read');
    const writer = await makeKey('write');

    const refused = await request(server)
      .post('/api/boards')
      .set(bearer(reader.secret))
      .send({ parentBoardId: board, title: 'From a script' })
      .expect(403);
    expect(refused.body.error.code).toBe('API_KEY_SCOPE_INSUFFICIENT');

    await request(server)
      .post('/api/boards')
      .set(bearer(writer.secret))
      .send({ parentBoardId: board, title: 'From a script' })
      .expect(201);
  });

  it('never reaches what guards the account, nor the keys themselves', async () => {
    const writer = await makeKey('write');
    for (const [method, path] of [
      ['post', '/api/auth/me/password'],
      ['delete', '/api/auth/me'],
      ['post', '/api/auth/me/export'],
      ['get', '/api/auth/me/api-keys'],
    ] as const) {
      const { body } = await request(server)[method](path).set(bearer(writer.secret)).send({});
      expect(body.error?.code).toBe('API_KEY_NOT_ALLOWED');
    }
  });

  it('stops working once revoked', async () => {
    const key = await makeKey('read');
    await request(server)
      .delete(`/api/auth/me/api-keys/${key.id}`)
      .set(bearer(adminToken))
      .expect(204);
    await request(server).get(`/api/workspaces/${workspace}`).set(bearer(key.secret)).expect(401);
  });
});
