import { newElementId, type BoardId, type WorkspaceId } from '@moodynote/shared-types';
import type { Server } from 'node:http';
import request from 'supertest';
import { boardElements } from '../src/database/schema';
import { bearer, createTestContext, resetState, TEST_PASSWORD, type TestContext } from './support';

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

const admin = () => bearer(adminToken);

const makeWorkspace = async (name: string): Promise<{ id: WorkspaceId; root: BoardId }> => {
  const { body } = await request(server)
    .post('/api/workspaces')
    .set(admin())
    .send({ name })
    .expect(201);
  return { id: body.id as WorkspaceId, root: body.rootBoardId as BoardId };
};

const createBoard = async (title: string, parent = root): Promise<BoardId> => {
  const { body } = await request(server)
    .post('/api/boards')
    .set(admin())
    .send({ title, parentBoardId: parent })
    .expect(201);
  return body.id as BoardId;
};

const insertCard = async (
  boardId: BoardId,
  type: 'note' | 'link' | 'container',
  searchText: string,
  options: { tags?: string[]; deleted?: boolean } = {},
): Promise<string> => {
  const id = newElementId();
  await context.db.insert(boardElements).values({
    id,
    boardId,
    type,
    x: 0,
    y: 0,
    width: 100,
    height: 100,
    zIndex: 0,
    data: {},
    searchText,
    tags: options.tags ?? [],
    deletedAt: options.deleted === true ? new Date() : null,
  });
  return id;
};

type SearchResult = {
  boards: { id: string; title: string; tags: string[] }[];
  cards: { id: string; boardId: string; boardTitle: string; text: string; tags: string[] }[];
};

const search = async (query: string, workspaceId = workspace): Promise<SearchResult> =>
  (
    await request(server)
      .get(`/api/workspaces/${workspaceId}/search?${query}`)
      .set(admin())
      .expect(200)
  ).body as SearchResult;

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
  ({ id: workspace, root } = await makeWorkspace('Art'));
});

describe('search', () => {
  it('finds cards by the start of their words, every word required, and leaves the deleted out', async () => {
    const forest = await createBoard('Forest level');
    const mossy = await insertCard(forest, 'note', 'Mossy rocks beside the river');
    await insertCard(forest, 'link', 'Concept art of deserts');
    await insertCard(forest, 'note', 'Mossy and long gone', { deleted: true });

    const found = await search('q=moss');
    expect(found.cards.map((entry) => entry.id)).toEqual([mossy]);
    expect(found.cards[0]).toMatchObject({ boardTitle: 'Forest level' });

    expect((await search('q=MOSS%20riv')).cards.map((entry) => entry.id)).toEqual([mossy]);
    expect((await search('q=moss%20desert')).cards).toEqual([]);
    expect((await search('q=oss')).cards).toEqual([]);
  });

  it('finds boards by their title, and leaves a portal card to its board', async () => {
    const forest = await createBoard('Forest level');
    await insertCard(root, 'container', 'Forest level');

    const found = await search('q=fore');
    expect(found.boards.map((entry) => entry.id)).toEqual([forest]);
    expect(found.cards).toEqual([]);
  });

  it('answers nothing from another workspace', async () => {
    const other = await makeWorkspace('Sound');
    await insertCard(other.root, 'note', 'Mossy ambience loop');

    expect((await search('q=moss')).cards).toEqual([]);
    expect((await search('q=moss', other.id)).cards).toHaveLength(1);
  });

  it('refuses a search with neither a word nor a tag', async () => {
    await request(server)
      .get(`/api/workspaces/${workspace}/search?q=%20!`)
      .set(admin())
      .expect(400);
  });
});

describe('tags', () => {
  it('are kept normalised on a board, refused on the root, and narrow the search', async () => {
    const desert = await createBoard('Desert');
    const { body } = await request(server)
      .patch(`/api/boards/${desert}`)
      .set(admin())
      .send({ tags: ['Biome', 'biome ', ' Warm  Light'] })
      .expect(200);
    expect(body.tags).toEqual(['biome', 'warm light']);

    await request(server)
      .patch(`/api/boards/${root}`)
      .set(admin())
      .send({ tags: ['x'] })
      .expect(409);

    const forest = await createBoard('Forest level');
    const reference = await insertCard(forest, 'note', 'Bark texture', {
      tags: ['reference', 'biome'],
    });
    await insertCard(forest, 'note', 'Bark again', { tags: ['reference'] });

    const biome = await search('tags=Biome');
    expect(biome.boards.map((entry) => entry.id)).toEqual([desert]);
    expect(biome.cards.map((entry) => entry.id)).toEqual([reference]);
    expect((await search('q=bark&tags=reference,biome')).cards.map((entry) => entry.id)).toEqual([
      reference,
    ]);

    const { body: used } = await request(server)
      .get(`/api/workspaces/${workspace}/tags`)
      .set(admin())
      .expect(200);
    expect(used.tags).toEqual([
      { tag: 'biome', count: 2 },
      { tag: 'reference', count: 2 },
      { tag: 'warm light', count: 1 },
    ]);
  });
});
