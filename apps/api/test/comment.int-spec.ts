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

const ADMIN_EMAIL = 'admin@example.com';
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
  board = created.body.rootBoardId as BoardId;
});

const admin = () => bearer(adminToken);

const addMemberAndSignIn = async (email: string, role: string): Promise<string> => {
  await seedUser(context, email);
  await request(server)
    .post(`/api/workspaces/${workspace}/members`)
    .set(admin())
    .send({ email, role })
    .expect(201);
  return signIn(server, email);
};

const comment = (token: string, text: string, parentCommentId: string | null = null) =>
  request(server)
    .post(`/api/boards/${board}/comments`)
    .set(bearer(token))
    .send({ elementId: CARD, body: commentBodyOf(text), parentCommentId });

describe('comments', () => {
  it('lets a commenter start a thread and reply, and anyone on the board read it', async () => {
    const commenter = await addMemberAndSignIn('commenter@example.com', 'commenter');
    const viewer = await addMemberAndSignIn('viewer@example.com', 'viewer');

    const thread = await comment(commenter, 'Too dark?').expect(201);
    expect(thread.body).toMatchObject({
      elementId: CARD,
      parentCommentId: null,
      resolvedAt: null,
      author: { displayName: expect.any(String) },
    });
    await comment(adminToken, 'Lighter then', thread.body.id).expect(201);

    const read = await request(server)
      .get(`/api/boards/${board}/comments`)
      .set(bearer(viewer))
      .expect(200);
    expect(read.body).toHaveLength(2);
    expect(read.body[1]).toMatchObject({ parentCommentId: thread.body.id });

    await comment(viewer, 'Me too').expect(403);
  });

  it('refuses a reply to a reply', async () => {
    const thread = await comment(adminToken, 'First').expect(201);
    const reply = await comment(adminToken, 'Second', thread.body.id).expect(201);

    const deeper = await comment(adminToken, 'Third', reply.body.id).expect(409);
    expect(deeper.body.error.code).toBe('COMMENT_NESTING_TOO_DEEP');
  });

  it('leaves resolving to an editor, and resolves the whole thread', async () => {
    const commenter = await addMemberAndSignIn('commenter@example.com', 'commenter');
    const thread = await comment(commenter, 'Too dark?').expect(201);
    const reply = await comment(adminToken, 'Fixed', thread.body.id).expect(201);

    await request(server)
      .post(`/api/boards/${board}/comments/${thread.body.id}/resolve`)
      .set(bearer(commenter))
      .expect(403);
    await request(server)
      .post(`/api/boards/${board}/comments/${reply.body.id}/resolve`)
      .set(admin())
      .expect(204);

    const read = await request(server)
      .get(`/api/boards/${board}/comments`)
      .set(admin())
      .expect(200);
    expect(read.body[0].resolvedAt).not.toBeNull();

    await request(server)
      .post(`/api/boards/${board}/comments/${thread.body.id}/reopen`)
      .set(admin())
      .expect(204);
    const reopened = await request(server)
      .get(`/api/boards/${board}/comments`)
      .set(admin())
      .expect(200);
    expect(reopened.body[0].resolvedAt).toBeNull();
  });

  it("keeps a comment's words its author's, and a thread goes with its first comment", async () => {
    const commenter = await addMemberAndSignIn('commenter@example.com', 'commenter');
    const thread = await comment(commenter, 'Too dark?').expect(201);
    await comment(adminToken, 'Lighter then', thread.body.id).expect(201);

    const edited = await request(server)
      .patch(`/api/boards/${board}/comments/${thread.body.id}`)
      .set(admin())
      .send({ body: commentBodyOf('Not mine') })
      .expect(403);
    expect(edited.body.error.code).toBe('COMMENT_AUTHOR_ONLY');
    await request(server)
      .patch(`/api/boards/${board}/comments/${thread.body.id}`)
      .set(bearer(commenter))
      .send({ body: commentBodyOf('Too dark, really?') })
      .expect(200);

    await request(server)
      .delete(`/api/boards/${board}/comments/${thread.body.id}`)
      .set(admin())
      .expect(204);
    const read = await request(server)
      .get(`/api/boards/${board}/comments`)
      .set(admin())
      .expect(200);
    expect(read.body).toEqual([]);
  });

  it('answers 404 for a comment of another board, and for a malformed id', async () => {
    const thread = await comment(adminToken, 'Here').expect(201);
    const other = await request(server)
      .post('/api/boards')
      .set(admin())
      .send({ parentBoardId: board, title: 'Elsewhere' })
      .expect(201);

    await request(server)
      .delete(`/api/boards/${other.body.id}/comments/${thread.body.id}`)
      .set(admin())
      .expect(404);
    await request(server).delete(`/api/boards/${board}/comments/nope`).set(admin()).expect(404);
  });

  it('keeps a mention of someone or some board in the workspace, and no other', async () => {
    const ada = await seedUser(context, 'ada@example.com');
    await request(server)
      .post(`/api/workspaces/${workspace}/members`)
      .set(admin())
      .send({ email: 'ada@example.com', role: 'viewer' })
      .expect(201);
    const stranger = await seedUser(context, 'eve@example.com');
    const theirs = await request(server)
      .post('/api/workspaces')
      .set(admin())
      .send({ name: 'Theirs' })
      .expect(201);
    const mention = (triggerCharacter: string, id: string, label: string) => ({
      type: 'mention',
      attrs: { id, label, mentionSuggestionChar: triggerCharacter },
    });

    const posted = await request(server)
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
                mention('@', ada, 'Ada'),
                { type: 'text', text: ' ' },
                mention('#', board, 'Old title'),
                { type: 'text', text: ' ' },
                mention('@', stranger, 'Eve'),
                { type: 'text', text: ' ' },
                mention('#', theirs.body.rootBoardId as string, 'Theirs'),
              ],
            },
          ],
        },
      })
      .expect(201);

    expect(posted.body.body.content[0].content).toEqual([
      mention('@', ada, 'ada@example.com'),
      { type: 'text', text: ' ' },
      mention('#', board, 'Art'),
      { type: 'text', text: ' @Eve #Theirs' },
    ]);
  });

  it('gives the last names of the people and boards a mention points at once they are gone', async () => {
    const ada = await seedUser(context, 'ada@example.com');
    await request(server)
      .post(`/api/workspaces/${workspace}/members`)
      .set(admin())
      .send({ email: 'ada@example.com', role: 'viewer' })
      .expect(201);
    const viewer = await signIn(server, 'ada@example.com');
    const draft = await request(server)
      .post('/api/boards')
      .set(admin())
      .send({ parentBoardId: board, title: 'Draft' })
      .expect(201);
    const sublevel = draft.body.id as string;
    await request(server)
      .patch(`/api/boards/${sublevel}`)
      .set(admin())
      .send({ title: 'Final campaign' })
      .expect(200);
    await request(server).delete(`/api/boards/${sublevel}`).set(admin()).expect(204);
    const theirs = await request(server)
      .post('/api/workspaces')
      .set(admin())
      .send({ name: 'Theirs' })
      .expect(201);

    const names = await request(server)
      .get(`/api/workspaces/${workspace}/mention-names`)
      .query({ people: ada, places: `${sublevel},${theirs.body.rootBoardId as string}` })
      .set(bearer(viewer))
      .expect(200);

    expect(names.body).toEqual({
      people: { [ada]: 'ada@example.com' },
      places: { [sublevel]: 'Final campaign' },
    });
  });
});
