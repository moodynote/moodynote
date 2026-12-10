import type { BoardId, WorkspaceId } from '@moodynote/shared-types';
import { sql } from 'drizzle-orm';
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

let context: TestContext;
let server: Server;
let adminToken: string;
let workspace: WorkspaceId;
let root: BoardId;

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
    .set(admin())
    .send({ name: 'Art' })
    .expect(201);
  workspace = created.body.id as WorkspaceId;
  root = created.body.rootBoardId as BoardId;
});

const admin = () => bearer(adminToken);

const createBoard = async (title: string, parentBoardId: BoardId = root): Promise<BoardId> => {
  const { body } = await request(server)
    .post('/api/boards')
    .set(admin())
    .send({ title, parentBoardId })
    .expect(201);
  return body.id as BoardId;
};

const shortcuts = async (token = adminToken) =>
  (await request(server).get('/api/me/shortcuts').set(bearer(token)).expect(200)).body as {
    favoriteBoards: { boardId: string; title: string; isRoot: boolean }[];
    favoriteWorkspaceIds: string[];
    recentBoards: {
      boardId: string;
      title: string;
      isRoot: boolean;
      workspaceName: string;
      path: string[];
      thumbnailVersion: number | null;
    }[];
  };

describe('recents', () => {
  it('lists the boards opened last, newest first, the canvas named as the root', async () => {
    const sketches = await createBoard('Sketches');
    await request(server).post(`/api/boards/${root}/opened`).set(admin()).expect(204);
    await request(server).post(`/api/boards/${sketches}/opened`).set(admin()).expect(204);

    const { recentBoards } = await shortcuts();
    expect(recentBoards.map((entry) => [entry.title, entry.isRoot, entry.workspaceName])).toEqual([
      ['Sketches', false, 'Art'],
      ['Art', true, 'Art'],
    ]);

    await request(server).post(`/api/boards/${root}/opened`).set(admin()).expect(204);
    expect((await shortcuts()).recentBoards.map((entry) => entry.title)).toEqual([
      'Art',
      'Sketches',
    ]);
  });

  it('says where each board is, without the canvas its workspace names', async () => {
    const sketches = await createBoard('Sketches');
    const inks = await createBoard('Inks', sketches);
    await request(server).post(`/api/boards/${sketches}/opened`).set(admin()).expect(204);
    await request(server).post(`/api/boards/${inks}/opened`).set(admin()).expect(204);

    const { recentBoards } = await shortcuts();
    expect(recentBoards.map((entry) => [entry.title, entry.path, entry.thumbnailVersion])).toEqual([
      ['Inks', ['Sketches'], null],
      ['Sketches', [], null],
    ]);
  });

  it('keeps eight, and drops a board deleted since', async () => {
    const boardIds: BoardId[] = [];
    for (let index = 0; index < 9; index += 1)
      boardIds.push(await createBoard(`Board ${String(index)}`));
    for (const id of boardIds) {
      await request(server).post(`/api/boards/${id}/opened`).set(admin()).expect(204);
    }

    const { recentBoards } = await shortcuts();
    expect(recentBoards).toHaveLength(8);
    expect(recentBoards[0]?.title).toBe('Board 8');

    await request(server)
      .delete(`/api/boards/${boardIds[8] ?? ''}`)
      .set(admin())
      .expect(204);
    expect((await shortcuts()).recentBoards[0]?.title).toBe('Board 7');
  });
});

describe('favourites', () => {
  it('stars and unstars a board and a workspace, once each however often asked', async () => {
    const sketches = await createBoard('Sketches');

    await request(server).put(`/api/boards/${sketches}/favorite`).set(admin()).expect(204);
    await request(server).put(`/api/boards/${sketches}/favorite`).set(admin()).expect(204);
    await request(server).put(`/api/workspaces/${workspace}/favorite`).set(admin()).expect(204);

    let listed = await shortcuts();
    expect(listed.favoriteBoards.map((entry) => entry.title)).toEqual(['Sketches']);
    expect(listed.favoriteWorkspaceIds).toEqual([workspace]);
    const [countRow] = await context.db.execute<{ count: number }>(
      sql`select count(*)::int as count from user_favorites`,
    );
    expect(countRow?.count).toBe(2);

    await request(server).delete(`/api/boards/${sketches}/favorite`).set(admin()).expect(204);
    await request(server).delete(`/api/workspaces/${workspace}/favorite`).set(admin()).expect(204);
    listed = await shortcuts();
    expect(listed.favoriteBoards).toEqual([]);
    expect(listed.favoriteWorkspaceIds).toEqual([]);
  });

  it('are kept to what the person can still reach', async () => {
    const sketches = await createBoard('Sketches');
    await seedUser(context, 'ada@example.com');
    await request(server)
      .post(`/api/workspaces/${workspace}/members`)
      .set(admin())
      .send({ email: 'ada@example.com', role: 'viewer' })
      .expect(201);
    const ada = await signIn(server, 'ada@example.com');

    await request(server).put(`/api/boards/${sketches}/favorite`).set(bearer(ada)).expect(204);
    await request(server).post(`/api/boards/${sketches}/opened`).set(bearer(ada)).expect(204);
    expect((await shortcuts(ada)).favoriteBoards).toHaveLength(1);

    const { body: me } = await request(server).get('/api/auth/me').set(bearer(ada)).expect(200);
    await request(server)
      .delete(`/api/workspaces/${workspace}/members/${me.id as string}`)
      .set(admin())
      .expect(204);
    const after = await shortcuts(ada);
    expect(after.favoriteBoards).toEqual([]);
    expect(after.recentBoards).toEqual([]);
  });

  it('cannot be written for a board out of reach', async () => {
    const sketches = await createBoard('Sketches');
    await seedUser(context, 'bo@example.com');
    const bo = await signIn(server, 'bo@example.com');

    await request(server).put(`/api/boards/${sketches}/favorite`).set(bearer(bo)).expect(403);
    await request(server).post(`/api/boards/${sketches}/opened`).set(bearer(bo)).expect(403);
    await request(server).put(`/api/workspaces/${workspace}/favorite`).set(bearer(bo)).expect(403);
  });
});
