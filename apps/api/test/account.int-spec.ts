import {
  commentBodyOf,
  FORMER_MEMBER_NAME,
  type BoardId,
  type CommentBody,
  type UserId,
  type WorkspaceId,
} from '@moodynote/shared-types';
import type { Server } from 'node:http';
import request from 'supertest';
import { AccountKeeper } from '../src/modules/account/account-closure.service';
import {
  bearer,
  createTestContext,
  resetState,
  seedUser,
  signIn,
  TEST_PASSWORD,
  type TestContext,
} from './support';

const MONTH_LATER = () => new Date(Date.now() + 31 * 24 * 60 * 60_000);

const ADMIN_EMAIL = 'admin@example.com';
const CARD = '01a03f32-0000-7000-8000-0000000000c1';

let context: TestContext;
let server: Server;
let adminToken: string;
let adminId: UserId;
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
      email: ADMIN_EMAIL,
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
  board = created.body.rootBoardId as BoardId;
});

const admin = () => bearer(adminToken);

const addMember = async (email: string, role: string): Promise<{ id: UserId; token: string }> => {
  const id = await seedUser(context, email);
  await request(server)
    .post(`/api/workspaces/${workspace}/members`)
    .set(admin())
    .send({ email, role })
    .expect(201);
  return { id, token: await signIn(server, email) };
};

const comment = (token: string, body: CommentBody) =>
  request(server)
    .post(`/api/boards/${board}/comments`)
    .set(bearer(token))
    .send({ elementId: CARD, body, parentCommentId: null })
    .expect(201);

const END_OF_CENTRAL_DIRECTORY_SIGNATURE = Buffer.from([0x50, 0x4b, 0x05, 0x06]);

const entryNames = (zip: Buffer): string[] => {
  const endOfDirectory = zip.lastIndexOf(END_OF_CENTRAL_DIRECTORY_SIGNATURE);
  const entryCount = zip.readUInt16LE(endOfDirectory + 10);
  let entryOffset = zip.readUInt32LE(endOfDirectory + 16);
  const names: string[] = [];
  for (let index = 0; index < entryCount; index += 1) {
    const nameLength = zip.readUInt16LE(entryOffset + 28);
    names.push(zip.toString('utf8', entryOffset + 46, entryOffset + 46 + nameLength));
    entryOffset +=
      46 + nameLength + zip.readUInt16LE(entryOffset + 30) + zip.readUInt16LE(entryOffset + 32);
  }
  return names;
};

const bytes = (response: request.Response, done: (error: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  response.on('data', (chunk: Buffer) => chunks.push(chunk));
  response.on('end', () => done(null, Buffer.concat(chunks)));
};

describe('your data', () => {
  it('downloads as one zip, from a ticket that opens it once', async () => {
    await comment(adminToken, commentBodyOf('Warmer, please'));

    const ticket = await request(server).post('/api/auth/me/export').set(admin()).expect(201);
    const address = ticket.body.address as string;
    expect(address).toMatch(/^\/api\/auth\/export\/[A-Za-z0-9_-]{43}$/);

    const response = await request(server)
      .get(address)
      .buffer(true)
      .parse(bytes as never)
      .expect(200);
    expect(response.headers['content-type']).toBe('application/zip');
    expect(response.headers['content-disposition']).toMatch(
      /attachment; filename="moodynote-data-/,
    );
    const names = entryNames(response.body as Buffer);
    expect(names).toEqual(
      expect.arrayContaining(['profile.json', 'workspaces.json', 'comments.json']),
    );
    expect(names.some((name) => name.startsWith('boards/Art/'))).toBe(true);

    await request(server).get(address).expect(401);
  });
});

const addLeavingMemberWithComments = async () => {
  const leaving = await addMember('leaving@example.com', 'commenter');
  const staying = await addMember('staying@example.com', 'commenter');
  await comment(leaving.token, commentBodyOf('My last word'));
  await comment(staying.token, {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [
          { type: 'text', text: 'Thanks ' },
          {
            type: 'mention',
            attrs: { id: leaving.id, label: 'leaving@example.com', mentionSuggestionChar: '@' },
          },
        ],
      },
    ],
  });
  return leaving;
};

const readComments = async (): Promise<string> =>
  JSON.stringify(
    (await request(server).get(`/api/boards/${board}/comments`).set(admin()).expect(200)).body,
  );

const signsIn = (expectedStatus: number) =>
  request(server)
    .post('/api/auth/login')
    .send({ email: 'leaving@example.com', password: TEST_PASSWORD })
    .expect(expectedStatus);

describe('deleting your account', () => {
  it('shuts it at once, and takes you when the month is over, leaving what you wrote', async () => {
    const leaving = await addLeavingMemberWithComments();

    const refused = await request(server)
      .delete('/api/auth/me')
      .set(bearer(leaving.token))
      .send({ password: 'not-the-password' })
      .expect(400);
    expect(refused.body.error.code).toBe('PASSWORD_INCORRECT');

    await request(server)
      .delete('/api/auth/me')
      .set(bearer(leaving.token))
      .send({ password: TEST_PASSWORD })
      .expect(204);
    await signsIn(401);
    expect(await readComments()).toContain('leaving@example.com');

    expect(await context.app.get(AccountKeeper).round(MONTH_LATER())).toBe(1);

    const listed = await readComments();
    expect(listed).not.toContain('leaving@example.com');
    expect(listed).toContain(FORMER_MEMBER_NAME);
    expect(listed).toContain('My last word');
    // Seeding fails while the address is still taken.
    await seedUser(context, 'leaving@example.com');
  });

  it('can be undone by an administrator within the month', async () => {
    const leaving = await addMember('leaving@example.com', 'commenter');
    await request(server)
      .delete('/api/auth/me')
      .set(bearer(leaving.token))
      .send({ password: TEST_PASSWORD })
      .expect(204);

    const waiting = await request(server).get(`/api/users/${leaving.id}`).set(admin()).expect(200);
    expect(waiting.body.deletionDueAt).not.toBeNull();

    const restored = await request(server)
      .patch(`/api/users/${leaving.id}`)
      .set(admin())
      .send({ isActive: true })
      .expect(200);
    expect(restored.body.deletionDueAt).toBeNull();
    await signsIn(200);
    expect(await context.app.get(AccountKeeper).round(MONTH_LATER())).toBe(0);
  });

  it('by an administrator, now, takes the person at once', async () => {
    const leaving = await addLeavingMemberWithComments();

    await request(server).delete(`/api/users/${leaving.id}?now=true`).set(admin()).expect(204);

    await request(server).get(`/api/users/${leaving.id}`).set(admin()).expect(404);
    expect(await readComments()).toContain(FORMER_MEMBER_NAME);
  });

  it('is refused while you are the only owner of a workspace', async () => {
    const owner = await addMember('owner@example.com', 'owner');
    await request(server)
      .delete(`/api/workspaces/${workspace}/members/${adminId}`)
      .set(admin())
      .expect(204);

    const { body } = await request(server)
      .delete('/api/auth/me')
      .set(bearer(owner.token))
      .send({ password: TEST_PASSWORD })
      .expect(409);
    expect(body.error.code).toBe('WORKSPACE_LAST_OWNER');
  });
});
