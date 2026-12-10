import { createBoardDoc, createElement, decodeBoardDoc, deleteElement } from '@moodynote/board-doc';
import type { BoardId, ElementId, WorkspaceId } from '@moodynote/shared-types';
import { JwtService } from '@nestjs/jwt';
import { sql } from 'drizzle-orm';
import type { Server } from 'node:http';
import request from 'supertest';
import * as Y from 'yjs';
import {
  bearer,
  createTestContext,
  resetState,
  seedUser,
  signIn,
  TEST_PASSWORD,
  type TestContext,
} from './support';

const ADMIN_EMAIL = 'admin@example.com';

let context: TestContext;
let server: Server;
let adminToken: string;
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
      email: ADMIN_EMAIL,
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
  rootBoard = created.body.rootBoardId as BoardId;
});

const admin = () => bearer(adminToken);

const realtimeService = () =>
  bearer(
    new JwtService({}).sign(
      { sub: 'realtime' },
      { secret: process.env.JWT_SECRET, audience: 'service', expiresIn: 60 },
    ),
  );

const createBoard = async (title: string, parentBoardId: BoardId = rootBoard): Promise<BoardId> => {
  const { body } = await request(server)
    .post('/api/boards')
    .set(admin())
    .send({ parentBoardId, title })
    .expect(201);
  return body.id as BoardId;
};

// Superagent buffers an octet-stream body as text unless a parser keeps the bytes.
const readBytes = (pending: request.Test): request.Test =>
  pending.buffer().parse((response, callback) => {
    const chunks: Buffer[] = [];
    response.on('data', (chunk: Buffer) => chunks.push(chunk));
    response.on('end', () => callback(null, Buffer.concat(chunks)));
  });

const loadDoc = async (boardId: BoardId): Promise<Y.Doc> => {
  const response = await readBytes(
    request(server).get(`/api/boards/${boardId}/doc`).set(admin()),
  ).expect(200);

  return decodeBoardDoc(new Uint8Array(response.body as Buffer));
};

const saveUpdate = (boardId: BoardId, update: Uint8Array) =>
  readBytes(
    request(server)
      .put(`/api/internal/boards/${boardId}/doc`)
      .set(realtimeService())
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.from(update)),
  );

const addNote = (doc: Y.Doc, text: string, id?: ElementId): ElementId =>
  createElement(doc, {
    ...(id === undefined ? {} : { id }),
    type: 'note',
    x: 0,
    y: 0,
    width: 200,
    height: 120,
    data: { variant: 'flat', color: '#ffffff' },
    text,
  });

const addContainer = (doc: Y.Doc, linkedBoardId: BoardId): ElementId =>
  createElement(doc, {
    type: 'container',
    x: 0,
    y: 0,
    width: 120,
    height: 120,
    data: { linkedBoardId, title: 'Card', color: '#1c5f59', icon: null },
  });

const projectedRows = async (boardId: BoardId) =>
  context.db.execute<{
    id: string;
    type: string;
    z_index: number;
    search_text: string | null;
    linked_board_id: string | null;
    deleted_at: Date | null;
  }>(
    sql`select id, type, z_index, search_text, linked_board_id, deleted_at from board_elements
        where board_id = ${boardId} order by z_index`,
  );

describe('the workspace canvas', () => {
  it('exists as soon as the workspace does, with a document already attached', async () => {
    const doc = await loadDoc(rootBoard);

    expect(doc.getMap('meta').get('boardId')).toBe(rootBoard);
  });

  it('is the only board in the workspace without a parent', async () => {
    await createBoard('One');
    await createBoard('Two');

    const { body } = await request(server)
      .get(`/api/boards?workspaceId=${workspace}`)
      .set(admin())
      .expect(200);

    const roots = body.filter((board: { parentBoardId: string | null }) => {
      return board.parentBoardId === null;
    });
    expect(body).toHaveLength(3);
    expect(roots.map((board: { id: string }) => board.id)).toEqual([rootBoard]);
  });

  it('carries the workspace name, and follows it when the workspace is renamed', async () => {
    await request(server)
      .patch(`/api/workspaces/${workspace}`)
      .set(admin())
      .send({ name: 'Level design' })
      .expect(200);

    const { body } = await request(server).get(`/api/boards/${rootBoard}`).set(admin()).expect(200);
    expect(body.title).toBe('Level design');
  });

  it('cannot be renamed on its own, which would make it disagree with the workspace', async () => {
    const { body } = await request(server)
      .patch(`/api/boards/${rootBoard}`)
      .set(admin())
      .send({ title: 'Something else' })
      .expect(409);

    expect(body.error.code).toBe('BOARD_ROOT_IMMUTABLE');
  });

  it('cannot be deleted, which would leave the workspace with nowhere to open', async () => {
    const { body } = await request(server)
      .delete(`/api/boards/${rootBoard}`)
      .set(admin())
      .expect(409);

    expect(body.error.code).toBe('BOARD_ROOT_IMMUTABLE');
  });
});

describe('the board tree', () => {
  it('nests a board under a parent and reports the breadcrumb root first', async () => {
    const child = await createBoard('Child');
    const grandchild = await createBoard('Grandchild', child);

    const { body } = await request(server)
      .get(`/api/boards/${grandchild}/breadcrumb`)
      .set(admin())
      .expect(200);

    expect(body.map((entry: { title: string }) => entry.title)).toEqual([
      'Art',
      'Child',
      'Grandchild',
    ]);
  });

  it('takes the workspace from the parent rather than from the request', async () => {
    const other = await request(server)
      .post('/api/workspaces')
      .set(admin())
      .send({ name: 'Levels' })
      .expect(201);

    const { body } = await request(server)
      .post('/api/boards')
      .set(admin())
      .send({ parentBoardId: other.body.rootBoardId, title: 'Child' })
      .expect(201);

    expect(body.workspaceId).toBe(other.body.id);
  });

  it('refuses a parent that does not exist', async () => {
    const { body } = await request(server)
      .post('/api/boards')
      .set(admin())
      .send({ parentBoardId: '11111111-1111-4111-8111-111111111111', title: 'Orphan' })
      .expect(404);

    expect(body.error.code).toBe('WORKSPACE_NOT_FOUND');
  });

  it('reports what a delete would take before doing it', async () => {
    const child = await createBoard('Child');
    const grandchild = await createBoard('Grandchild', child);

    const doc = createBoardDoc(grandchild);
    addNote(doc, 'note on the grandchild');
    await saveUpdate(grandchild, Y.encodeStateAsUpdate(doc)).expect(200);

    const { body } = await request(server)
      .get(`/api/boards/${child}/deletion-impact`)
      .set(admin())
      .expect(200);

    expect(body).toEqual({ boardCount: 2, elementCount: 1 });
  });

  it('cascade soft-deletes the whole subtree', async () => {
    const child = await createBoard('Child');
    const grandchild = await createBoard('Grandchild', child);

    await request(server).delete(`/api/boards/${child}`).set(admin()).expect(204);

    for (const board of [child, grandchild]) {
      await request(server).get(`/api/boards/${board}`).set(admin()).expect(404);
    }
    await request(server).get(`/api/boards/${rootBoard}`).set(admin()).expect(200);
  });

  it('leaves a sibling subtree alone', async () => {
    const doomed = await createBoard('Doomed');
    const spared = await createBoard('Spared');

    await request(server).delete(`/api/boards/${doomed}`).set(admin()).expect(204);

    await request(server).get(`/api/boards/${spared}`).set(admin()).expect(200);
    await request(server).get(`/api/boards/${rootBoard}`).set(admin()).expect(200);
  });

  it('answers 404 for a board of a deleted workspace', async () => {
    const child = await createBoard('Child');

    await request(server).delete(`/api/workspaces/${workspace}`).set(admin()).expect(204);

    for (const board of [rootBoard, child]) {
      await request(server).get(`/api/boards/${board}`).set(admin()).expect(404);
      await request(server).get(`/api/boards/${board}/breadcrumb`).set(admin()).expect(404);
    }
  });

  it('answers 404 for an id that is not a uuid', async () => {
    await request(server).get('/api/boards/not-a-uuid').set(admin()).expect(404);
  });
});

describe('the document plane', () => {
  it('merges an update rather than replacing the stored state', async () => {
    const board = await createBoard('Root');

    const first = createBoardDoc(board);
    addNote(first, 'from the first client');

    const second = createBoardDoc(board);
    addNote(second, 'from the second client');

    await saveUpdate(board, Y.encodeStateAsUpdate(first)).expect(200);
    const saved = await saveUpdate(board, Y.encodeStateAsUpdate(second)).expect(200);

    const echoed = decodeBoardDoc(new Uint8Array(saved.body as Buffer));
    expect(echoed.getMap('elements').size).toBe(2);

    const merged = await loadDoc(board);
    expect(merged.getMap('elements').size).toBe(2);
  });

  it('returns a state vector so a client can ask for only the delta', async () => {
    const board = await createBoard('Root');
    const doc = createBoardDoc(board);
    addNote(doc, 'hello');
    await saveUpdate(board, Y.encodeStateAsUpdate(doc)).expect(200);

    const response = await request(server).get(`/api/boards/${board}/doc`).set(admin()).expect(200);

    const header: unknown = response.headers['x-state-vector'];
    expect(typeof header).toBe('string');
    expect(Buffer.from(header as string, 'base64').length).toBeGreaterThan(0);
  });

  it('refuses a body that is not raw bytes', async () => {
    const board = await createBoard('Root');

    await request(server)
      .put(`/api/internal/boards/${board}/doc`)
      .set(realtimeService())
      .send({ not: 'bytes' })
      .expect(400);
  });
});

describe('the projection', () => {
  it('writes one row per element with a resolved z-index', async () => {
    const board = await createBoard('Root');
    const doc = createBoardDoc(board);
    addNote(doc, 'first');
    addNote(doc, 'second');
    await saveUpdate(board, Y.encodeStateAsUpdate(doc)).expect(200);

    const rows = [...(await projectedRows(board))];
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => row.z_index)).toEqual([0, 1]);
    expect(rows.map((row) => row.search_text)).toEqual(['first', 'second']);
  });

  it('soft-deletes a row whose element left the document, rather than removing it', async () => {
    const board = await createBoard('Root');
    const doc = createBoardDoc(board);
    const note = addNote(doc, 'doomed');
    await saveUpdate(board, Y.encodeStateAsUpdate(doc)).expect(200);

    deleteElement(doc, note);
    await saveUpdate(board, Y.encodeStateAsUpdate(doc)).expect(200);

    const rows = [...(await projectedRows(board))];
    expect(rows).toHaveLength(1);
    expect(rows[0]?.deleted_at).not.toBeNull();
  });

  it('revives a row when the element comes back', async () => {
    const board = await createBoard('Root');
    const doc = createBoardDoc(board);
    const note = addNote(doc, 'here');
    await saveUpdate(board, Y.encodeStateAsUpdate(doc)).expect(200);

    deleteElement(doc, note);
    await saveUpdate(board, Y.encodeStateAsUpdate(doc)).expect(200);

    // Same doc as the delete, so Yjs orders the set after it instead of by client id.
    addNote(doc, 'here again', note);
    await saveUpdate(board, Y.encodeStateAsUpdate(doc)).expect(200);

    const rows = [...(await projectedRows(board))];
    expect(rows).toHaveLength(1);
    expect(rows[0]?.deleted_at).toBeNull();
  });

  it('lets a board be placed again after its card was removed', async () => {
    const parent = await createBoard('Parent');
    const target = await createBoard('Target', parent);
    const doc = createBoardDoc(parent);
    const card = addContainer(doc, target);
    await saveUpdate(parent, Y.encodeStateAsUpdate(doc)).expect(200);

    deleteElement(doc, card);
    await saveUpdate(parent, Y.encodeStateAsUpdate(doc)).expect(200);

    addContainer(doc, target);
    await saveUpdate(parent, Y.encodeStateAsUpdate(doc)).expect(200);

    const rows = [...(await projectedRows(parent))];
    expect(rows.filter((row) => row.deleted_at === null)).toHaveLength(1);
    expect(rows.filter((row) => row.linked_board_id === target)).toHaveLength(2);
  });

  it('goes on saving a board whose card points at one deleted for good', async () => {
    const parent = await createBoard('Parent');
    const target = await createBoard('Target', parent);
    const doc = createBoardDoc(parent);
    const card = addContainer(doc, target);
    await saveUpdate(parent, Y.encodeStateAsUpdate(doc)).expect(200);

    await request(server).delete(`/api/boards/${target}`).set(admin()).expect(204);
    await request(server)
      .delete(`/api/workspaces/${workspace}/trash/boards/${target}`)
      .set(admin())
      .expect(204);

    const note = addNote(doc, 'written after');
    await saveUpdate(parent, Y.encodeStateAsUpdate(doc)).expect(200);

    const rows = [...(await projectedRows(parent))].filter((row) => row.deleted_at === null);
    expect(new Set(rows.map((row) => row.id))).toEqual(new Set([card, note]));
    expect(rows.find((row) => row.id === card)?.linked_board_id).toBeNull();
    expect(rows.find((row) => row.id === note)?.search_text).toBe('written after');
  });

  it('records when the projection last ran', async () => {
    const board = await createBoard('Root');
    const doc = createBoardDoc(board);
    addNote(doc, 'note');
    await saveUpdate(board, Y.encodeStateAsUpdate(doc)).expect(200);

    const [row] = [
      ...(await context.db.execute<{ projected_at: Date | null }>(
        sql`select projected_at from board_documents where board_id = ${board}`,
      )),
    ];
    expect(row?.projected_at).not.toBeNull();
  });
});

describe('authorization', () => {
  it('answers the role a member reaches a board with', async () => {
    const board = await createBoard('Root');
    await seedUser(context, 'viewer@example.com');
    await request(server)
      .post(`/api/workspaces/${workspace}/members`)
      .set(admin())
      .send({ email: 'viewer@example.com', role: 'viewer' })
      .expect(201);
    const token = await signIn(server, 'viewer@example.com');

    const viewer = await request(server)
      .get(`/api/boards/${board}/access`)
      .set(bearer(token))
      .expect(200);
    expect(viewer.body).toEqual({
      role: 'viewer',
      sources: [{ type: 'direct', role: 'viewer' }],
      workspaceId: workspace,
    });

    const owner = await request(server).get(`/api/boards/${board}/access`).set(admin()).expect(200);
    expect(owner.body.role).toBe('owner');

    await request(server).get(`/api/boards/${board}/doc`).set(bearer(token)).expect(200);
  });

  it('keeps the access answer from someone outside the workspace', async () => {
    const board = await createBoard('Root');
    await seedUser(context, 'stranger@example.com');
    const token = await signIn(server, 'stranger@example.com');

    await request(server).get(`/api/boards/${board}/access`).set(bearer(token)).expect(403);
  });

  it('takes a write only from the realtime service', async () => {
    const board = await createBoard('Root');
    const doc = createBoardDoc(board);
    addNote(doc, 'not allowed');
    const update = Buffer.from(Y.encodeStateAsUpdate(doc));
    const octets = { 'Content-Type': 'application/octet-stream' };

    await request(server)
      .put(`/api/boards/${board}/doc`)
      .set(admin())
      .set(octets)
      .send(update)
      .expect(404);
    await request(server)
      .put(`/api/internal/boards/${board}/doc`)
      .set(admin())
      .set(octets)
      .send(update)
      .expect(401);
    await request(server)
      .put(`/api/internal/boards/${board}/doc`)
      .set(octets)
      .send(update)
      .expect(401);
    await request(server).get(`/api/internal/boards/${board}/doc`).set(admin()).expect(401);

    await saveUpdate(board, update).expect(200);
    const loaded = await readBytes(
      request(server).get(`/api/internal/boards/${board}/doc`).set(realtimeService()),
    ).expect(200);
    expect(decodeBoardDoc(new Uint8Array(loaded.body as Buffer)).getMap('elements').size).toBe(1);
  });

  it('hides a board in a workspace the caller cannot reach', async () => {
    const board = await createBoard('Root');
    await seedUser(context, 'stranger@example.com');
    const token = await signIn(server, 'stranger@example.com');

    await request(server).get(`/api/boards/${board}`).set(bearer(token)).expect(403);
  });

  it('refuses an unauthenticated caller', async () => {
    const board = await createBoard('Root');
    await request(server).get(`/api/boards/${board}`).expect(401);
  });
});
