import {
  auditPageSchema,
  type AuditAction,
  type BoardId,
  type UserId,
  type WorkspaceId,
} from '@moodynote/shared-types';
import { sql } from 'drizzle-orm';
import type { Server } from 'node:http';
import sharp from 'sharp';
import request from 'supertest';
import { TrashService } from '../src/modules/trash/trash.service';
import {
  bearer,
  createTestContext,
  resetState,
  seedUser,
  signIn,
  TEST_PASSWORD,
  type TestContext,
} from './support';

const DAY_MS = 24 * 60 * 60_000;

let context: TestContext;
let server: Server;
let adminToken: string;
let adminId: UserId;
let workspace: WorkspaceId;
let rootBoard: BoardId;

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
  adminId = bootstrap.body.user.id as UserId;
  const created = await request(server)
    .post('/api/workspaces')
    .set(bearer(adminToken))
    .send({ name: 'Art' })
    .expect(201);
  workspace = created.body.id as WorkspaceId;
  rootBoard = created.body.rootBoardId as BoardId;
});

const admin = () => bearer(adminToken);

const createBoard = async (title: string, parentBoardId: BoardId = rootBoard): Promise<BoardId> => {
  const { body } = await request(server)
    .post('/api/boards')
    .set(admin())
    .send({ parentBoardId, title })
    .expect(201);
  return body.id as BoardId;
};

const listTrashedBoards = async () =>
  (await request(server).get(`/api/workspaces/${workspace}/trash/boards`).set(admin()).expect(200))
    .body as {
    id: string;
    title: string;
    path: string[];
    thumbnailVersion: number | null;
    boardCount: number;
    deletedBy: { id: string; name: string } | null;
    goesAt: string;
  }[];

const renderPicture = () =>
  sharp({ create: { width: 64, height: 36, channels: 4, background: '#f1c453' } })
    .png()
    .toBuffer();

const fetchAuditLog = async (action: AuditAction) =>
  auditPageSchema.parse(
    (await request(server).get(`/api/admin/audit?action=${action}`).set(admin()).expect(200)).body,
  );

const liveBoards = async () =>
  context.db.execute<{ id: string; parent: string | null }>(
    sql`select id, parent_board_id as parent from boards where workspace_id = ${workspace} and deleted_at is null`,
  );

describe("a workspace's boards in the trash", () => {
  it('come back with the boards deleted along with them, where they were', async () => {
    const moodboard = await createBoard('Moodboard');
    const below = await createBoard('Below', moodboard);
    await request(server).delete(`/api/boards/${moodboard}`).set(admin()).expect(204);

    const listed = await listTrashedBoards();
    expect(listed).toHaveLength(1);
    expect(listed[0]).toMatchObject({ id: moodboard, title: 'Moodboard', boardCount: 2 });
    expect(new Date(listed[0]?.goesAt ?? 0).getTime()).toBeGreaterThan(Date.now() + 29 * DAY_MS);

    await request(server)
      .post(`/api/workspaces/${workspace}/trash/boards/${moodboard}/restore`)
      .set(admin())
      .expect(204);

    const live = await liveBoards();
    expect(live.map((board) => board.id)).toEqual(expect.arrayContaining([moodboard, below]));
    expect(live.find((board) => board.id === moodboard)?.parent).toBe(rootBoard);
    expect(await listTrashedBoards()).toEqual([]);
  });

  it('say who deleted them and where they were, and keep their picture', async () => {
    const moodboard = await createBoard('Moodboard');
    const inside = await createBoard('Inside', moodboard);
    await request(server)
      .put(`/api/boards/${inside}/thumbnail/light`)
      .set(admin())
      .set('Content-Type', 'application/octet-stream')
      .send(await renderPicture())
      .expect(204);
    await request(server).delete(`/api/boards/${inside}`).set(admin()).expect(204);

    expect(await listTrashedBoards()).toEqual([
      expect.objectContaining({
        id: inside,
        path: ['Moodboard'],
        thumbnailVersion: expect.any(Number) as number,
        deletedBy: { id: adminId, name: 'Admin' },
      }),
    ]);

    const trashThumbnailPath = `/api/assets/workspaces/${workspace}/trash/boards/${inside}/thumbnail/light`;
    const answered = await request(server).get(trashThumbnailPath).set(admin()).expect(200);
    expect(answered.headers['content-type']).toBe('image/webp');
    await request(server)
      .get(`/api/assets/boards/${inside}/thumbnail/light`)
      .set(admin())
      .expect(404);

    await seedUser(context, 'viewer@example.com');
    await request(server)
      .post(`/api/workspaces/${workspace}/members`)
      .set(admin())
      .send({ email: 'viewer@example.com', role: 'viewer' })
      .expect(201);
    const viewer = await signIn(server, 'viewer@example.com');
    await request(server).get(trashThumbnailPath).set(bearer(viewer)).expect(403);

    await request(server)
      .post(`/api/workspaces/${workspace}/trash/boards/${inside}/restore`)
      .set(admin())
      .expect(204);
    const [row] = await context.db.execute<{ by: string | null }>(
      sql`select deleted_by as by from boards where id = ${inside}`,
    );
    expect(row?.by).toBeNull();
    await request(server).get(trashThumbnailPath).set(admin()).expect(404);
  });

  it('come back under the first board when the one above is still in the trash', async () => {
    const outer = await createBoard('Outer');
    const inner = await createBoard('Inner', outer);
    await request(server).delete(`/api/boards/${inner}`).set(admin()).expect(204);
    await request(server).delete(`/api/boards/${outer}`).set(admin()).expect(204);

    await request(server)
      .post(`/api/workspaces/${workspace}/trash/boards/${inner}/restore`)
      .set(admin())
      .expect(204);

    const live = await liveBoards();
    expect(live.find((board) => board.id === inner)?.parent).toBe(rootBoard);
  });

  it('go for good by the hand of an owner, and not by an editor', async () => {
    const doomed = await createBoard('Doomed');
    await request(server).delete(`/api/boards/${doomed}`).set(admin()).expect(204);
    await seedUser(context, 'editor@example.com');
    await request(server)
      .post(`/api/workspaces/${workspace}/members`)
      .set(admin())
      .send({ email: 'editor@example.com', role: 'editor' })
      .expect(201);
    const editor = await signIn(server, 'editor@example.com');

    await request(server)
      .delete(`/api/workspaces/${workspace}/trash/boards/${doomed}`)
      .set(bearer(editor))
      .expect(403);
    await request(server)
      .delete(`/api/workspaces/${workspace}/trash/boards/${doomed}`)
      .set(admin())
      .expect(204);

    const [row] = await context.db.execute<{ count: number }>(
      sql`select count(*)::int as count from boards where id = ${doomed}`,
    );
    expect(row?.count).toBe(0);

    const log = await fetchAuditLog('board.purged');
    expect(log.events[0]?.metadata).toEqual({ title: 'Doomed', workspaceId: workspace, boards: 1 });
    expect(log.names).toEqual({ [workspace]: 'Art' });
  });

  it('are only boards in the trash: a live one is neither restored nor purged', async () => {
    const live = await createBoard('Live');
    await request(server)
      .post(`/api/workspaces/${workspace}/trash/boards/${live}/restore`)
      .set(admin())
      .expect(404);
    await request(server)
      .delete(`/api/workspaces/${workspace}/trash/boards/${live}`)
      .set(admin())
      .expect(404);
  });
});

describe('workspaces in the trash', () => {
  it('come back, or go for good, by an administrator', async () => {
    await request(server).delete(`/api/workspaces/${workspace}`).set(admin()).expect(204);

    const { body } = await request(server)
      .get('/api/admin/trash/workspaces')
      .set(admin())
      .expect(200);
    expect(body).toEqual([
      expect.objectContaining({
        id: workspace,
        name: 'Art',
        deletedBy: { id: adminId, name: 'Admin' },
      }),
    ]);

    await request(server)
      .post(`/api/admin/trash/workspaces/${workspace}/restore`)
      .set(admin())
      .expect(204);
    await request(server).get(`/api/workspaces/${workspace}`).set(admin()).expect(200);

    await request(server).delete(`/api/workspaces/${workspace}`).set(admin()).expect(204);
    await request(server)
      .delete(`/api/admin/trash/workspaces/${workspace}`)
      .set(admin())
      .expect(204);
    const [row] = await context.db.execute<{ count: number }>(
      sql`select count(*)::int as count from workspaces where id = ${workspace}`,
    );
    expect(row?.count).toBe(0);

    const log = await fetchAuditLog('workspace.purged');
    expect(log.events[0]?.metadata).toEqual({ name: 'Art' });
    expect(log.names).toEqual({});
  });
});

describe('the hourly round', () => {
  const runTrashRound = (at: Date) => context.app.get(TrashService).round(at);

  it('lets go of what has been in the trash longer than the instance keeps it, and no sooner', async () => {
    const board = await createBoard('Old');
    await request(server).delete(`/api/boards/${board}`).set(admin()).expect(204);

    await runTrashRound(new Date(Date.now() + 29 * DAY_MS));
    expect(await listTrashedBoards()).toHaveLength(1);

    await runTrashRound(new Date(Date.now() + 31 * DAY_MS));
    expect(await listTrashedBoards()).toEqual([]);
  });

  it('takes out a file no card names, once it has been unnamed long enough, and spares a named one', async () => {
    const insertAsset = (id: string, sha: string) =>
      context.db.execute(sql`
        insert into assets (id, workspace_id, sha256, mime_type, size_bytes, storage_key, created_by)
        values (${id}, ${workspace}, ${sha}, 'image/png', 1, ${`assets/${workspace}/${sha}`}, ${adminId})`);
    const named = '01a03f32-0000-7000-8000-00000000aa01';
    const unnamed = '01a03f32-0000-7000-8000-00000000aa02';
    await insertAsset(named, 'a'.repeat(64));
    await insertAsset(unnamed, 'b'.repeat(64));
    await context.db.execute(sql`
      insert into board_elements (id, board_id, type, x, y, width, height, z_index, data, deleted_at)
      values ('01a03f32-0000-7000-8000-00000000ee01', ${rootBoard}, 'image', 0, 0, 10, 10, 0,
        ${JSON.stringify({ assetId: named })}::jsonb, now())`);

    const start = new Date();
    await runTrashRound(start);
    await runTrashRound(new Date(start.getTime() + 31 * DAY_MS));

    const left = await context.db.execute<{ id: string }>(
      sql`select id from assets where workspace_id = ${workspace}`,
    );
    expect(left.map((row) => row.id)).toEqual([named]);
  });
});

describe("a board's cards in the trash", () => {
  const CARD = '01a03f32-0000-7000-8000-00000000cc01';
  const content = [
    {
      element: 'paragraph',
      attributes: {},
      children: [{ text: [{ insert: 'Kept', attributes: { bold: true } }] }],
    },
  ];

  beforeEach(async () => {
    await context.db.execute(sql`
      insert into board_elements (id, board_id, type, x, y, width, height, z_index, data, content,
        search_text, deleted_at)
      values (${CARD}, ${rootBoard}, 'note', 10, 20, 240, 160, 0,
        ${JSON.stringify({ variant: 'flat', color: '#ffffff' })}::jsonb,
        ${JSON.stringify(content)}::jsonb, 'Kept', now())`);
  });

  it('are listed with what they need to come back as they were', async () => {
    const { body } = await request(server)
      .get(`/api/boards/${rootBoard}/trash`)
      .set(admin())
      .expect(200);
    expect(body).toEqual([
      expect.objectContaining({ id: CARD, type: 'note', x: 10, y: 20, label: 'Kept', content }),
    ]);
  });

  it('go for good by an owner, with their comments', async () => {
    await context.db.execute(sql`
      insert into comments (id, board_id, element_id, author_id, rich_text)
      values ('01a03f32-0000-7000-8000-00000000cd01', ${rootBoard}, ${CARD}, ${adminId},
        ${JSON.stringify({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hm' }] }] })}::jsonb)`);

    await request(server)
      .post(`/api/boards/${rootBoard}/trash/purge`)
      .set(admin())
      .send({ ids: [CARD] })
      .expect(204);

    const [left] = await context.db.execute<{ cards: number; comments: number }>(sql`
      select (select count(*)::int from board_elements where id = ${CARD}) as cards,
        (select count(*)::int from comments where element_id = ${CARD}) as comments`);
    expect(left).toEqual({ cards: 0, comments: 0 });
  });
});
