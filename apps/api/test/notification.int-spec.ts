import { commentBodyOf, type BoardId, type WorkspaceId } from '@moodynote/shared-types';
import type { Server } from 'node:http';
import request from 'supertest';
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

const bell = async (token: string) =>
  (await request(server).get('/api/notifications').set(bearer(token)).expect(200)).body as {
    items: {
      actor: { name: string } | null;
      boardTitle: string | null;
      payload: Record<string, unknown>;
    }[];
    unread: number;
  };

describe('the bell', () => {
  it('tells someone they were added to a workspace, by whom and as what', async () => {
    const ada = await addMember('ada@example.com', 'commenter');

    const told = await bell(ada.token);

    expect(told.unread).toBe(1);
    expect(told.items[0]).toMatchObject({
      actor: { name: 'Admin' },
      boardTitle: null,
      payload: { kind: 'workspace', change: 'added', workspaceName: 'Art', role: 'commenter' },
    });
  });

  it('tells whom a comment mentions, and who wrote in a thread that was answered', async () => {
    const ada = await addMember('ada@example.com', 'commenter');
    const bo = await addMember('bo@example.com', 'commenter');
    await request(server).post('/api/notifications/read').set(bearer(ada.token)).expect(204);
    await request(server).post('/api/notifications/read').set(bearer(bo.token)).expect(204);

    const thread = await request(server)
      .post(`/api/boards/${board}/comments`)
      .set(bearer(bo.token))
      .send({
        elementId: CARD,
        body: {
          type: 'doc',
          content: [
            {
              type: 'paragraph',
              content: [
                { type: 'text', text: 'Ask ' },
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
    await request(server)
      .post(`/api/boards/${board}/comments`)
      .set(bearer(ada.token))
      .send({ elementId: CARD, body: commentBodyOf('Done'), parentCommentId: thread.body.id })
      .expect(201);

    const adas = await bell(ada.token);
    expect(adas.unread).toBe(1);
    expect(adas.items[0]).toMatchObject({
      actor: { name: 'bo@example.com' },
      boardTitle: 'Art',
      payload: {
        kind: 'mention',
        source: 'comment',
        elementId: CARD,
        excerpt: 'Ask @ada@example.com',
      },
    });

    const bos = await bell(bo.token);
    expect(bos.unread).toBe(1);
    expect(bos.items[0]).toMatchObject({ payload: { kind: 'comment', excerpt: 'Done' } });
  });

  it('counts nothing once opened, and keeps what it showed', async () => {
    const ada = await addMember('ada@example.com', 'viewer');

    await request(server).post('/api/notifications/read').set(bearer(ada.token)).expect(204);
    const told = await bell(ada.token);

    expect(told.unread).toBe(0);
    expect(told.items).toHaveLength(1);
  });

  it('tells a new role, newest first', async () => {
    await addMember('ada@example.com', 'viewer');
    const bo = await addMember('bo@example.com', 'viewer');
    await request(server)
      .patch(`/api/workspaces/${workspace}/members/${bo.id}`)
      .set(admin())
      .send({ role: 'editor' })
      .expect(204);

    const bos = await bell(bo.token);
    expect(bos.items.map((item) => item.payload.change)).toEqual(['role', 'added']);
  });

  it('takes out one notification or all of them, and only their own', async () => {
    const ada = await addMember('ada@example.com', 'viewer');
    const bo = await addMember('bo@example.com', 'viewer');
    await request(server)
      .patch(`/api/workspaces/${workspace}/members/${ada.id}`)
      .set(admin())
      .send({ role: 'editor' })
      .expect(204);
    const [newest] = (
      await request(server).get('/api/notifications').set(bearer(ada.token)).expect(200)
    ).body.items as { id: string }[];

    await request(server)
      .delete(`/api/notifications/${newest?.id ?? ''}`)
      .set(bearer(bo.token))
      .expect(204);
    expect((await bell(ada.token)).items).toHaveLength(2);

    await request(server)
      .delete(`/api/notifications/${newest?.id ?? ''}`)
      .set(bearer(ada.token))
      .expect(204);
    expect((await bell(ada.token)).items.map((item) => item.payload.change)).toEqual(['added']);

    await request(server).delete('/api/notifications').set(bearer(ada.token)).expect(204);
    expect(await bell(ada.token)).toEqual({ items: [], unread: 0 });
    expect((await bell(bo.token)).items).toHaveLength(1);
  });
});
