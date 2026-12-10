import { createBoardDoc, createElement, decodeBoardDoc, elementCount } from '@moodynote/board-doc';
import { newBoardVersionId, type BoardId, type WorkspaceId } from '@moodynote/shared-types';
import { JwtService } from '@nestjs/jwt';
import { sql } from 'drizzle-orm';
import type { Server } from 'node:http';
import request from 'supertest';
import * as Y from 'yjs';
import { boardVersions } from '../src/database/schema';
import { VersionKeeper } from '../src/modules/version/version.service';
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

const stateWith = (noteCount: number): Buffer => {
  const doc = createBoardDoc(board);
  for (let index = 0; index < noteCount; index += 1) {
    createElement(doc, {
      type: 'note',
      x: index * 10,
      y: 0,
      width: 220,
      height: 160,
      data: { variant: 'sticky', color: '#f6e7a1' },
      text: `note ${String(index)}`,
    });
  }
  return Buffer.from(Y.encodeStateAsUpdate(doc));
};

const save = (state: Buffer, label?: string, token = adminToken) =>
  request(server)
    .post(
      `/api/boards/${board}/versions${label === undefined ? '' : `?label=${encodeURIComponent(label)}`}`,
    )
    .set(bearer(token))
    .set('Content-Type', 'application/octet-stream')
    .send(state);

const readBytes = (pending: request.Test): request.Test =>
  pending.buffer().parse((response, callback) => {
    const chunks: Buffer[] = [];
    response.on('data', (chunk: Buffer) => chunks.push(chunk));
    response.on('end', () => callback(null, Buffer.concat(chunks)));
  });

const list = async (token = adminToken) =>
  (await request(server).get(`/api/boards/${board}/versions`).set(bearer(token)).expect(200))
    .body as {
    versions: {
      id: string;
      label: string | null;
      manual: boolean;
      elementCount: number;
      createdBy: { name: string } | null;
    }[];
  };

const rename = (id: string, label: string, token = adminToken) =>
  request(server).patch(`/api/boards/${board}/versions/${id}`).set(bearer(token)).send({ label });

const remove = (id: string, token = adminToken) =>
  request(server).delete(`/api/boards/${board}/versions/${id}`).set(bearer(token));

const addMember = async (email: string, role: 'viewer' | 'editor' | 'owner') => {
  await seedUser(context, email);
  await request(server)
    .post(`/api/workspaces/${workspace}/members`)
    .set(admin())
    .send({ email, role })
    .expect(201);
  return signIn(server, email);
};

describe('a version saved by hand', () => {
  it('is listed with its name and count, read back whole, and deleted', async () => {
    const saved = await save(stateWith(3), 'Before the review').expect(201);
    expect(saved.body).toMatchObject({
      label: 'Before the review',
      manual: true,
      elementCount: 3,
      createdBy: { name: 'Admin' },
    });

    expect((await list()).versions.map((version) => version.label)).toEqual(['Before the review']);

    const bytes = await readBytes(
      request(server)
        .get(`/api/boards/${board}/versions/${saved.body.id as string}/state`)
        .set(admin()),
    ).expect(200);
    expect(elementCount(decodeBoardDoc(new Uint8Array(bytes.body as Buffer)))).toBe(3);

    await request(server)
      .delete(`/api/boards/${board}/versions/${saved.body.id as string}`)
      .set(admin())
      .expect(204);
    expect((await list()).versions).toEqual([]);
  });

  it('refuses a body that is not a state of this board', async () => {
    await save(Buffer.from([1, 2, 3])).expect(400);
    await request(server)
      .post(`/api/boards/${board}/versions`)
      .set(admin())
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.alloc(0))
      .expect(400);
  });

  it('is read by a viewer, and saved, named or deleted only by an editor', async () => {
    const viewer = await addMember('viewer@example.com', 'viewer');
    const saved = await save(stateWith(1)).expect(201);

    expect((await list(viewer)).versions).toHaveLength(1);
    await save(stateWith(1), undefined, viewer).expect(403);
    await rename(saved.body.id as string, 'Mine', viewer).expect(403);
    await remove(saved.body.id as string, viewer).expect(403);
  });

  it('is renamed or deleted by whoever kept it, or an owner, and not by another editor', async () => {
    const bea = await addMember('bea@example.com', 'editor');
    const owner = await addMember('owner@example.com', 'owner');
    const theirs = (await save(stateWith(1), 'Admin kept this').expect(201)).body.id as string;
    const hers = (await save(stateWith(2), 'Bea kept this', bea).expect(201)).body.id as string;

    const refused = await rename(theirs, 'Mine now', bea).expect(403);
    expect(refused.body).toMatchObject({ error: { code: 'VERSION_KEEPER_ONLY' } });
    await remove(theirs, bea).expect(403);
    await rename(theirs, '', bea).expect(400);

    expect((await rename(hers, 'Renamed', bea).expect(200)).body).toMatchObject({
      label: 'Renamed',
      manual: true,
      createdBy: { name: 'bea@example.com' },
    });
    await rename(hers, 'Overseen', owner).expect(200);
    await remove(hers, owner).expect(204);
    await remove(theirs).expect(204);
    expect((await list()).versions).toEqual([]);
  });
});

describe('a version taken by itself', () => {
  const keeper = () => context.app.get(VersionKeeper);

  const write = (state: Buffer) =>
    request(server)
      .put(`/api/internal/boards/${board}/doc`)
      .set(
        bearer(
          new JwtService({}).sign(
            { sub: 'realtime' },
            { secret: process.env.JWT_SECRET, audience: 'service', expiresIn: 60 },
          ),
        ),
      )
      .set('Content-Type', 'application/octet-stream')
      .send(state)
      .expect(200);

  it('comes once a written board has rested, and not again until it changes', async () => {
    await context.db.execute(
      sql`update boards set created_at = now() - interval '20 minutes' where id = ${board}`,
    );
    await write(stateWith(2));
    await keeper().round();
    expect((await list()).versions).toEqual([]);

    await context.db.execute(
      sql`update board_documents set updated_at = now() - interval '10 minutes' where board_id = ${board}`,
    );
    await keeper().round();
    const taken = (await list()).versions;
    expect(taken).toHaveLength(1);
    expect(taken[0]).toMatchObject({ manual: false, label: null, elementCount: 2 });

    await keeper().round();
    expect((await list()).versions).toHaveLength(1);
  });

  it('goes after thirty days, while one saved by hand stays', async () => {
    await context.db.execute(
      sql`update boards set created_at = now() - interval '1 hour' where id = ${board}`,
    );
    await save(stateWith(1), 'Kept').expect(201);
    await context.db.execute(
      sql`update board_versions set created_at = now() - interval '20 minutes'`,
    );
    await write(stateWith(1));
    await context.db.execute(
      sql`update board_documents set updated_at = now() - interval '10 minutes' where board_id = ${board}`,
    );
    await keeper().round();
    expect((await list()).versions).toHaveLength(2);

    await context.db.execute(
      sql`update board_versions set created_at = now() - interval '31 days'`,
    );
    await context.db.execute(
      sql`update board_documents set updated_at = now() - interval '32 days' where board_id = ${board}`,
    );
    await keeper().round();
    expect((await list()).versions.map((version) => version.label)).toEqual(['Kept']);
  });

  it('comes every half hour of work without a rest', async () => {
    await context.db.execute(
      sql`update boards set created_at = now() - interval '1 hour' where id = ${board}`,
    );
    await write(stateWith(1));
    await keeper().round();
    expect((await list()).versions).toHaveLength(1);

    await write(stateWith(2));
    await keeper().round();
    expect((await list()).versions).toHaveLength(1);

    await context.db.execute(
      sql`update board_versions set created_at = now() - interval '31 minutes'`,
    );
    await write(stateWith(3));
    await keeper().round();
    // Each write is merged into the document, so this version holds 1 + 2 + 3 notes.
    expect((await list()).versions.map((version) => version.elementCount)).toEqual([6, 1]);
  });

  it('is kept once named, by whoever named it', async () => {
    const bea = await addMember('bea@example.com', 'editor');
    await context.db.execute(
      sql`update boards set created_at = now() - interval '20 minutes' where id = ${board}`,
    );
    await write(stateWith(2));
    await context.db.execute(
      sql`update board_documents set updated_at = now() - interval '10 minutes' where board_id = ${board}`,
    );
    await keeper().round();
    const [taken] = (await list()).versions;
    expect(taken).toMatchObject({ manual: false, createdBy: null });

    expect((await rename(taken?.id ?? '', 'Worth keeping', bea).expect(200)).body).toMatchObject({
      label: 'Worth keeping',
      manual: true,
      createdBy: { name: 'bea@example.com' },
    });

    await context.db.execute(
      sql`update board_versions set created_at = now() - interval '31 days'`,
    );
    await context.db.execute(
      sql`update board_documents set updated_at = now() - interval '32 days' where board_id = ${board}`,
    );
    await keeper().round();
    expect((await list()).versions.map((version) => version.label)).toEqual(['Worth keeping']);
  });

  it('thins out to the last of each day after a day, while one saved by hand stays', async () => {
    const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000);
    const daysAgoAtUtcHour = (days: number, hour: number) => {
      const at = new Date();
      at.setUTCDate(at.getUTCDate() - days);
      at.setUTCHours(hour, 0, 0, 0);
      return at;
    };
    const taken = [
      [1, hoursAgo(2)],
      [2, hoursAgo(3)],
      [3, daysAgoAtUtcHour(3, 10)],
      [4, daysAgoAtUtcHour(3, 15)],
      [5, daysAgoAtUtcHour(5, 12)],
      [6, daysAgoAtUtcHour(31, 12)],
    ] as const;
    await context.db.insert(boardVersions).values([
      ...taken.map(([noteCount, createdAt]) => ({
        id: newBoardVersionId(),
        boardId: board,
        state: stateWith(noteCount),
        elementCount: noteCount,
        createdAt,
      })),
      {
        id: newBoardVersionId(),
        boardId: board,
        state: stateWith(7),
        label: 'Kept',
        isManualCheckpoint: true,
        elementCount: 7,
        createdAt: daysAgoAtUtcHour(3, 11),
      },
    ]);

    await keeper().round();

    expect((await list()).versions.map((version) => version.elementCount)).toEqual([1, 2, 4, 7, 5]);
  });

  it('is not taken of a board nobody has written in', async () => {
    await context.db.execute(
      sql`update board_documents set updated_at = now() - interval '10 minutes' where board_id = ${board}`,
    );
    await context.db.execute(
      sql`update boards set created_at = now() - interval '10 minutes' where id = ${board}`,
    );
    await keeper().round();
    expect((await list()).versions).toEqual([]);
  });
});
