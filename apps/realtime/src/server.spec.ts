import { HocuspocusProvider } from '@hocuspocus/provider';
import type { BoardId } from '@moodynote/shared-types';
import { sign, verify, type JwtPayload } from 'jsonwebtoken';
import { createServer, type Server } from 'node:http';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { createBoardApi } from './api-client';
import { createBoardHooks } from './board-hooks';
import { createRealtimeServer, type RealtimeServer } from './server';
import { createApiTokenCheck, createServiceTokenSigner, SERVICE_AUDIENCE } from './service-token';

const SECRET = 'a-test-secret-long-enough-to-pass-the-schema';
const BOARD = '11111111-1111-4111-8111-111111111111' as BoardId;
const WORKSPACE = '44444444-4444-4444-8444-444444444444';

const ANNA = '22222222-2222-4222-8222-222222222222';
const BRUNO = '33333333-3333-4333-8333-333333333333';

const signAccessToken = (userId: string): string =>
  sign({ sub: userId }, SECRET, { audience: 'access' });

const signApiToken = (): string => sign({ sub: 'api' }, SECRET, { audience: SERVICE_AUDIENCE });

type StubApi = {
  server: Server;
  url: string;
  roles: Map<string, string>;
  stored: () => Y.Doc;
  stores: () => number;
};

const startStubApi = async (): Promise<StubApi> => {
  const state = new Y.Doc();
  const roles = new Map<string, string>([
    [ANNA, 'editor'],
    [BRUNO, 'editor'],
  ]);
  let storeCount = 0;

  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      const bearer = request.headers.authorization?.replace('Bearer ', '') ?? '';
      const url = request.url ?? '';

      if (url === `/api/boards/${BOARD}/access`) {
        let claims: JwtPayload;
        try {
          claims = verify(bearer, SECRET, { audience: 'access' }) as JwtPayload;
        } catch {
          response.writeHead(401).end();
          return;
        }
        const role = roles.get(claims.sub ?? '');
        if (role === undefined) {
          response.writeHead(403).end();
          return;
        }
        response.writeHead(200, { 'content-type': 'application/json' });
        response.end(
          JSON.stringify({ role, sources: [{ type: 'direct', role }], workspaceId: WORKSPACE }),
        );
        return;
      }

      if (url === `/api/internal/boards/${BOARD}/doc`) {
        try {
          verify(bearer, SECRET, { audience: SERVICE_AUDIENCE });
        } catch {
          response.writeHead(401).end();
          return;
        }
        if (request.method === 'PUT') {
          Y.applyUpdate(state, new Uint8Array(Buffer.concat(chunks)));
          storeCount += 1;
        }
        response.writeHead(200, { 'content-type': 'application/octet-stream' });
        response.end(Buffer.from(Y.encodeStateAsUpdate(state)));
        return;
      }

      response.writeHead(404).end();
    });
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('no port');

  return {
    server,
    url: `http://127.0.0.1:${address.port}`,
    roles,
    stored: () => state,
    stores: () => storeCount,
  };
};

const until = async (condition: () => boolean, what: string): Promise<void> => {
  const deadline = Date.now() + 5_000;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
};

let api: StubApi;
let realtime: RealtimeServer;
const providers: HocuspocusProvider[] = [];

const connect = (token: string, document = new Y.Doc()) => {
  const events: string[] = [];
  const presence: string[] = [];
  const provider = new HocuspocusProvider({
    url: `ws://127.0.0.1:${realtime.port()}/realtime`,
    name: BOARD,
    document,
    token,
    onSynced: () => events.push('synced'),
    onAuthenticated: ({ scope }) => events.push(`let in:${scope}`),
    onAuthenticationFailed: ({ reason }) => events.push(`refused:${reason}`),
    onStateless: ({ payload }) => {
      if (/"type":"(presentation|moved)"/.test(payload)) presence.push(payload);
      else events.push(`told:${payload}`);
    },
  });
  providers.push(provider);
  return { provider, document, events, presence };
};

const accessChanged = (body: unknown, token = signApiToken()) =>
  fetch(`http://127.0.0.1:${realtime.port()}/internal/access-changed`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

const boardsChanged = (body: unknown, token = signApiToken()) =>
  fetch(`http://127.0.0.1:${realtime.port()}/internal/boards-changed`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

const commentsChanged = (body: unknown, token = signApiToken()) =>
  fetch(`http://127.0.0.1:${realtime.port()}/internal/comments-changed`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

const notificationsChanged = (body: unknown, token = signApiToken()) =>
  fetch(`http://127.0.0.1:${realtime.port()}/internal/notifications-changed`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

beforeEach(async () => {
  api = await startStubApi();
  realtime = createRealtimeServer({
    hooks: createBoardHooks({
      api: createBoardApi({ baseUrl: api.url, signServiceToken: createServiceTokenSigner(SECRET) }),
      logger: { warn: () => undefined, error: () => undefined },
    }),
    version: 'test',
    acceptsApiToken: createApiTokenCheck(SECRET),
    debounceMs: 50,
    maxDebounceMs: 200,
  });
  await realtime.listen(0, '127.0.0.1');
});

afterEach(async () => {
  for (const provider of providers.splice(0)) provider.destroy();
  await realtime.destroy();
  await new Promise<void>((resolve) => api.server.close(() => resolve()));
});

describe('the transport', () => {
  it('opens a board from the API and carries an edit to another socket and back to the API', async () => {
    api.stored().getMap('elements').set('seed', 'from the database');
    const editor = connect(signAccessToken(ANNA));
    const other = connect(signAccessToken(BRUNO));

    await until(() => editor.events.includes('synced') && other.events.includes('synced'), 'sync');
    expect(other.document.getMap('elements').get('seed')).toBe('from the database');

    editor.document.getMap('elements').set('note', 'typed on one socket');

    await until(
      () => other.document.getMap('elements').get('note') === 'typed on one socket',
      'the edit on the other socket',
    );
    await until(() => api.stores() > 0, 'a store');
    expect(api.stored().getMap('elements').get('note')).toBe('typed on one socket');
  });

  it('drops what a viewer writes, on the server, before anyone else sees it', async () => {
    api.roles.set(BRUNO, 'viewer');
    const editor = connect(signAccessToken(ANNA));
    const viewer = connect(signAccessToken(BRUNO));
    await until(() => editor.events.includes('synced') && viewer.events.includes('synced'), 'sync');

    viewer.document.getMap('elements').set('note', 'from a viewer');
    editor.document.getMap('elements').set('marker', 'after');

    await until(() => viewer.document.getMap('elements').get('marker') === 'after', 'the marker');
    expect(editor.document.getMap('elements').get('note')).toBeUndefined();
  });

  it('refuses a token the API does not know, naming the reason', async () => {
    const stranger = connect('expired-token');

    await until(() => stranger.events.length > 0, 'a refusal');
    expect(stranger.events).toEqual(['refused:unauthorized']);
  });

  it('answers health with what it holds', async () => {
    const editor = connect(signAccessToken(ANNA));
    await until(() => editor.events.includes('synced'), 'sync');

    const response = await fetch(`http://127.0.0.1:${realtime.port()}/realtime/health`);
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(200);
    expect(body).toMatchObject({ status: 'ok', service: 'realtime', documents: 1, connections: 1 });
  });
});

describe("a change to someone's access, with the board open", () => {
  it('makes that person ask again, and their next write lands nowhere', async () => {
    const anna = connect(signAccessToken(ANNA));
    const bruno = connect(signAccessToken(BRUNO));
    await until(() => anna.events.includes('synced') && bruno.events.includes('synced'), 'sync');

    api.roles.set(ANNA, 'viewer');
    const response = await accessChanged({ userIds: [ANNA] });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ reset: 1 });

    await until(() => anna.events.includes('let in:readonly'), 'the new scope');
    anna.document.getMap('elements').set('note', 'after the change');
    bruno.document.getMap('elements').set('marker', 'after');
    await until(() => anna.document.getMap('elements').get('marker') === 'after', 'the marker');
    expect(bruno.document.getMap('elements').get('note')).toBeUndefined();

    expect(bruno.events.filter((event) => event.startsWith('let in'))).toEqual([
      'let in:read-write',
    ]);
  });

  it('lets go of the hand of someone who leaves after a reset', async () => {
    const anna = connect(signAccessToken(ANNA));
    const bruno = connect(signAccessToken(BRUNO));
    await until(() => anna.events.includes('synced') && bruno.events.includes('synced'), 'sync');
    const annaClientId = anna.document.clientID;
    const readAnnaHandOnBruno = () =>
      bruno.provider.awareness?.getStates().get(annaClientId)?.hand as unknown;
    anna.provider.setAwarenessField('hand', 'before');
    await until(() => readAnnaHandOnBruno() === 'before', 'her hand');

    await accessChanged({ userIds: [ANNA] });
    await until(
      () => anna.events.filter((event) => event.startsWith('let in')).length === 2,
      'her return',
    );
    anna.provider.setAwarenessField('hand', 'after');
    await until(() => readAnnaHandOnBruno() === 'after', 'her hand after the reset');

    // Closing only the socket, as a closed tab does, sends no awareness removal.
    anna.provider.configuration.websocketProvider.destroy();
    await until(() => readAnnaHandOnBruno() === undefined, 'her hand gone');
  }, 15_000);

  it('closes the board to someone who lost it', async () => {
    const anna = connect(signAccessToken(ANNA));
    await until(() => anna.events.includes('synced'), 'sync');

    api.roles.delete(ANNA);
    await accessChanged({ userIds: [ANNA] });

    await until(() => anna.events.includes('refused:forbidden'), 'the refusal');
  });

  it('gives a role back as readily as it takes one away', async () => {
    api.roles.set(ANNA, 'viewer');
    const anna = connect(signAccessToken(ANNA));
    await until(() => anna.events.includes('let in:readonly'), 'the first scope');

    api.roles.set(ANNA, 'editor');
    await accessChanged({ userIds: [ANNA] });

    await until(() => anna.events.includes('let in:read-write'), 'the new scope');
  });

  it('is told only by the API, and only with a list of people', async () => {
    const anna = connect(signAccessToken(ANNA));
    await until(() => anna.events.includes('synced'), 'sync');

    expect((await accessChanged({ userIds: [ANNA] }, 'not-a-token')).status).toBe(401);
    // This service's own token has the same audience and must still be refused.
    expect(
      (await accessChanged({ userIds: [ANNA] }, createServiceTokenSigner(SECRET)())).status,
    ).toBe(401);
    expect((await accessChanged({ userIds: [] })).status).toBe(400);
    expect((await accessChanged({ userIds: ['not-a-uuid'] })).status).toBe(400);

    expect(anna.events.filter((event) => event.startsWith('let in'))).toEqual([
      'let in:read-write',
    ]);
  });
});

describe('a change to the boards of a workspace', () => {
  const ELSEWHERE = '55555555-5555-4555-8555-555555555555';

  it('tells every socket on a board it names, and only those', async () => {
    const anna = connect(signAccessToken(ANNA));
    const bruno = connect(signAccessToken(BRUNO));
    await until(() => anna.events.includes('synced') && bruno.events.includes('synced'), 'sync');

    const passedOver = await boardsChanged({ workspaceId: WORKSPACE, boardIds: [ELSEWHERE] });
    expect(await passedOver.json()).toEqual({ told: 0 });

    const response = await boardsChanged({ workspaceId: WORKSPACE, boardIds: [ELSEWHERE, BOARD] });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ told: 2 });

    const told = `told:${JSON.stringify({ type: 'boards-changed', workspaceId: WORKSPACE })}`;
    await until(() => anna.events.includes(told) && bruno.events.includes(told), 'both told');
    expect(anna.events.filter((event) => event.startsWith('told:'))).toEqual([told]);
  });

  it('is told only by the API, and only with a workspace and its boards', async () => {
    const anna = connect(signAccessToken(ANNA));
    await until(() => anna.events.includes('synced'), 'sync');
    const body = { workspaceId: WORKSPACE, boardIds: [BOARD] };

    expect((await boardsChanged(body, 'not-a-token')).status).toBe(401);
    expect((await boardsChanged(body, createServiceTokenSigner(SECRET)())).status).toBe(401);
    expect((await boardsChanged({ workspaceId: WORKSPACE, boardIds: [] })).status).toBe(400);
    expect((await boardsChanged({ boardIds: [BOARD] })).status).toBe(400);
    expect((await boardsChanged({ workspaceId: 'nope', boardIds: [BOARD] })).status).toBe(400);

    expect(anna.events.some((event) => event.startsWith('told:'))).toBe(false);
  });
});

describe('presenting', () => {
  it('tells a socket as it joins that nobody presents in its workspace', async () => {
    const anna = connect(signAccessToken(ANNA));
    await until(() => anna.presence.length > 0, 'told on joining');

    expect(anna.presence).toEqual([
      JSON.stringify({
        type: 'presentation',
        workspaceId: WORKSPACE,
        presenterId: null,
        boardId: null,
      }),
    ]);
  });
});

describe('a change to the comments of a board', () => {
  const ELSEWHERE = '55555555-5555-4555-8555-555555555555';

  it('tells every socket on that board, and nobody for a board nobody has open', async () => {
    const anna = connect(signAccessToken(ANNA));
    const bruno = connect(signAccessToken(BRUNO));
    await until(() => anna.events.includes('synced') && bruno.events.includes('synced'), 'sync');

    expect(await (await commentsChanged({ boardId: ELSEWHERE })).json()).toEqual({ told: 0 });
    const response = await commentsChanged({ boardId: BOARD });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ told: 2 });

    const told = `told:${JSON.stringify({ type: 'comments-changed', boardId: BOARD })}`;
    await until(() => anna.events.includes(told) && bruno.events.includes(told), 'both told');
  });

  it('is told only by the API, and only with a board', async () => {
    const anna = connect(signAccessToken(ANNA));
    await until(() => anna.events.includes('synced'), 'sync');

    expect((await commentsChanged({ boardId: BOARD }, 'not-a-token')).status).toBe(401);
    expect((await commentsChanged({ boardId: 'nope' })).status).toBe(400);
    expect((await commentsChanged({})).status).toBe(400);

    expect(anna.events.some((event) => event.startsWith('told:'))).toBe(false);
  });
});

describe('a change to the notifications of some people', () => {
  it('tells each of their sockets, and nobody else', async () => {
    const anna = connect(signAccessToken(ANNA));
    const bruno = connect(signAccessToken(BRUNO));
    await until(() => anna.events.includes('synced') && bruno.events.includes('synced'), 'sync');

    const response = await notificationsChanged({ userIds: [ANNA] });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ told: 1 });

    const told = `told:${JSON.stringify({ type: 'notifications-changed' })}`;
    await until(() => anna.events.includes(told), 'anna told');
    expect(bruno.events.includes(told)).toBe(false);
  });

  it('is told only by the API, and only with ids', async () => {
    const anna = connect(signAccessToken(ANNA));
    await until(() => anna.events.includes('synced'), 'sync');

    expect((await notificationsChanged({ userIds: [ANNA] }, 'not-a-token')).status).toBe(401);
    expect((await notificationsChanged({ userIds: ['nope'] })).status).toBe(400);
    expect((await notificationsChanged({})).status).toBe(400);

    expect(anna.events.some((event) => event.startsWith('told:'))).toBe(false);
  });
});
