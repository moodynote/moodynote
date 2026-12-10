import { createBoardDoc, createElement, elementCount, templateOf } from '@moodynote/board-doc';
import type { BoardId, UserId, WorkspaceId } from '@moodynote/shared-types';
import { sql } from 'drizzle-orm';
import type { Server } from 'node:http';
import request from 'supertest';
import * as Y from 'yjs';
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
const PICTURE_ASSET_ID = '01a03f32-0000-7000-8000-00000000ab01';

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

const templateBytes = (fill: (doc: Y.Doc) => void): Buffer => {
  const doc = createBoardDoc('01a03f32-0000-7000-8000-0000000000b1' as BoardId);
  fill(doc);
  return Buffer.from(Y.encodeStateAsUpdate(templateOf(doc)));
};

const addNote = (doc: Y.Doc, text: string) =>
  createElement(doc, {
    type: 'note',
    x: 40,
    y: 60,
    width: 220,
    height: 160,
    data: { variant: 'sticky', color: '#ffffff' },
    text,
  });

const saveTemplate = (
  bytes: Buffer,
  name = 'Moodboard',
  token = adminToken,
  workspaceId = workspace,
) =>
  request(server)
    .post(`/api/workspaces/${workspaceId}/templates`)
    .query({ name, kind: 'board' })
    .set(bearer(token))
    .set('Content-Type', 'application/octet-stream')
    .send(bytes);

// Superagent buffers an octet-stream as text unless told to keep the bytes.
const readBytes = (pending: request.Test): request.Test =>
  pending.buffer().parse((response, callback) => {
    const chunks: Buffer[] = [];
    response.on('data', (chunk: Buffer) => chunks.push(chunk));
    response.on('end', () => callback(null, Buffer.concat(chunks)));
  });

const makeBoard = (template?: string) =>
  request(server)
    .post('/api/boards')
    .set(admin())
    .send({ parentBoardId: rootBoard, title: 'From a template', template });

const cardsOf = async (board: string) =>
  context.db.execute<{ id: string; type: string; text: string | null; title: string | null }>(sql`
    select id, type, search_text as text, data->>'title' as title
    from board_elements where board_id = ${board} and deleted_at is null order by z_index`);

const addMember = async (email: string, role: 'viewer' | 'editor') => {
  await seedUser(context, email);
  await request(server)
    .post(`/api/workspaces/${workspace}/members`)
    .set(admin())
    .send({ email, role })
    .expect(201);
  return signIn(server, email);
};

describe("a workspace's templates", () => {
  it('make a board with the cards they were saved with, under new ids', async () => {
    let savedNoteId = '';
    const made = await saveTemplate(
      templateBytes((doc) => {
        savedNoteId = addNote(doc, 'Palette first');
      }),
    ).expect(201);
    expect(made.body).toMatchObject({ name: 'Moodboard', kind: 'board', workspaceId: workspace });

    const listed = await request(server)
      .get(`/api/workspaces/${workspace}/templates`)
      .set(admin())
      .expect(200);
    expect(listed.body).toEqual([made.body]);

    const board = await makeBoard(made.body.id as string).expect(201);
    const cards = await cardsOf(board.body.id as string);
    expect(cards.map(({ type, text }) => ({ type, text }))).toEqual([
      { type: 'note', text: 'Palette first' },
    ]);
    expect(cards[0]?.id).not.toBe(savedNoteId);
  });

  it("make a board from the instance's own, with its frames named", async () => {
    const board = await makeBoard('kanban').expect(201);
    const frames = (await cardsOf(board.body.id as string)).filter((card) => card.type === 'frame');
    expect(frames.map((frame) => frame.title)).toEqual(['To do', 'Doing', 'Done']);
  });

  it("start a new workspace's root, and only the instance's own do", async () => {
    const created = await request(server)
      .post('/api/workspaces')
      .set(admin())
      .send({ name: 'Planning', template: 'kanban' })
      .expect(201);
    const frames = (await cardsOf(created.body.rootBoardId as string)).filter(
      (card) => card.type === 'frame',
    );
    expect(frames.map((frame) => frame.title)).toEqual(['To do', 'Doing', 'Done']);

    const saved = await saveTemplate(templateBytes((doc) => addNote(doc, 'Elsewhere'))).expect(201);
    await request(server)
      .post('/api/workspaces')
      .set(admin())
      .send({ name: 'Other', template: saved.body.id })
      .expect(400);
  });

  it('are renamed and deleted, and a board made from one keeps its cards', async () => {
    const made = await saveTemplate(templateBytes((doc) => addNote(doc, 'Kept'))).expect(201);
    const id = made.body.id as string;
    const board = await makeBoard(id).expect(201);

    await request(server)
      .patch(`/api/workspaces/${workspace}/templates/${id}`)
      .set(admin())
      .send({ name: '  Renamed  ' })
      .expect(200)
      .expect(({ body }) => expect(body.name).toBe('Renamed'));
    await request(server)
      .delete(`/api/workspaces/${workspace}/templates/${id}`)
      .set(admin())
      .expect(204);

    await makeBoard(id)
      .expect(404)
      .expect(({ body }) => expect(body.error.code).toBe('TEMPLATE_NOT_FOUND'));
    expect(await cardsOf(board.body.id as string)).toHaveLength(1);
  });

  it('are seen by a viewer and saved only by those who may make a board', async () => {
    await saveTemplate(templateBytes((doc) => addNote(doc, 'Seen'))).expect(201);
    const viewer = await addMember('viewer@example.com', 'viewer');

    await request(server)
      .get(`/api/workspaces/${workspace}/templates`)
      .set(bearer(viewer))
      .expect(200)
      .expect(({ body }) => expect(body).toHaveLength(1));
    await saveTemplate(
      templateBytes((doc) => addNote(doc, 'Refused')),
      'No',
      viewer,
    ).expect(403);
  });

  it('answer their cards to whoever sees them, and to nobody elsewhere', async () => {
    const made = await saveTemplate(templateBytes((doc) => addNote(doc, 'Drawn in small'))).expect(
      201,
    );
    const id = made.body.id as string;
    const viewer = await addMember('viewer@example.com', 'viewer');

    const answered = await readBytes(
      request(server)
        .get(`/api/workspaces/${workspace}/templates/${id}/content`)
        .set(bearer(viewer)),
    ).expect(200);
    expect(answered.headers['content-type']).toMatch(/^application\/octet-stream/);
    const cardsDoc = new Y.Doc();
    Y.applyUpdate(cardsDoc, answered.body as Buffer);
    expect(elementCount(cardsDoc)).toBe(1);

    const other = await request(server)
      .post('/api/workspaces')
      .set(admin())
      .send({ name: 'Other' })
      .expect(201);
    await request(server)
      .get(`/api/workspaces/${other.body.id as string}/templates/${id}/content`)
      .set(admin())
      .expect(404)
      .expect(({ body }) => expect(body.error.code).toBe('TEMPLATE_NOT_FOUND'));

    await seedUser(context, 'outsider@example.com');
    const outsider = await signIn(server, 'outsider@example.com');
    await request(server)
      .get(`/api/workspaces/${workspace}/templates/${id}/content`)
      .set(bearer(outsider))
      .expect(403);
  });

  it("are not another workspace's to start a board from", async () => {
    const other = await request(server)
      .post('/api/workspaces')
      .set(admin())
      .send({ name: 'Other' })
      .expect(201);
    const theirs = await saveTemplate(
      templateBytes((doc) => addNote(doc, 'Theirs')),
      'Theirs',
      adminToken,
      other.body.id as WorkspaceId,
    ).expect(201);

    await makeBoard(theirs.body.id as string).expect(404);
  });

  it('refuse bytes with nothing a board can take', async () => {
    await saveTemplate(templateBytes(() => undefined)).expect(400);
    await saveTemplate(Buffer.from('not a document')).expect(400);
  });

  it('keep the files their cards name', async () => {
    await context.db.execute(sql`
      insert into assets (id, workspace_id, sha256, mime_type, size_bytes, storage_key, created_by)
      values (${PICTURE_ASSET_ID}, ${workspace}, ${'c'.repeat(64)}, 'image/png', 1,
        ${`assets/${workspace}/${'c'.repeat(64)}`}, ${adminId})`);
    await saveTemplate(
      templateBytes((doc) =>
        createElement(doc, {
          type: 'image',
          x: 0,
          y: 0,
          width: 300,
          height: 200,
          data: {
            assetId: PICTURE_ASSET_ID as never,
            naturalWidth: 300,
            naturalHeight: 200,
            alt: null,
          },
        }),
      ),
    ).expect(201);

    const runTrashRound = (at: Date) => context.app.get(TrashService).round(at);
    const start = new Date();
    await runTrashRound(start);
    await runTrashRound(new Date(start.getTime() + 31 * DAY_MS));

    const left = await context.db.execute<{ id: string }>(
      sql`select id from assets where workspace_id = ${workspace}`,
    );
    expect(left.map((row) => row.id)).toEqual([PICTURE_ASSET_ID]);
  });
});
