import type { BoardAccess, BoardId, WorkspaceId, WorkspaceRole } from '@moodynote/shared-types';
import type { onAuthenticatePayload, onStoreDocumentPayload } from '@hocuspocus/server';
import { sign } from 'jsonwebtoken';
import { describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { ApiFailure, type BoardApi } from './api-client';
import { ConnectionRefused, createBoardHooks } from './board-hooks';

const BOARD = '11111111-1111-4111-8111-111111111111' as BoardId;
const USER = '22222222-2222-4222-8222-222222222222';
const WORKSPACE = '33333333-3333-4333-8333-333333333333' as WorkspaceId;

const access = (role: WorkspaceRole): BoardAccess => ({
  role,
  sources: [{ type: 'direct', role }],
  workspaceId: WORKSPACE,
});

const fakeApi = (overrides: Partial<BoardApi> = {}): BoardApi => ({
  access: vi.fn().mockResolvedValue(access('editor')),
  loadDocument: vi.fn().mockResolvedValue(new Uint8Array([1, 2, 3])),
  saveDocument: vi.fn().mockResolvedValue(undefined),
  ...overrides,
});

const quiet = { warn: vi.fn(), error: vi.fn() };

// Only the fields the hook reads.
const authenticating = (token: string, documentName: string = BOARD) => {
  const connectionConfig = { readOnly: false, isAuthenticated: false };
  return {
    payload: { token, documentName, connectionConfig } as onAuthenticatePayload,
    connectionConfig,
  };
};

const storing = (document: Y.Doc, documentName: string = BOARD) =>
  ({ document, documentName }) as unknown as onStoreDocumentPayload;

describe('opening a board', () => {
  it('lets an editor write and hands the role to the connection', async () => {
    const api = fakeApi();
    const { payload, connectionConfig } = authenticating('user-token');

    const context = await createBoardHooks({ api, logger: quiet }).onAuthenticate(payload);

    expect(api.access).toHaveBeenCalledWith(BOARD, 'user-token');
    expect(connectionConfig.readOnly).toBe(false);
    expect(context).toEqual({ role: 'editor', userId: null, workspaceId: WORKSPACE });
  });

  it('remembers whose socket it is, from the token the API accepted', async () => {
    const token = sign({ sub: USER }, 'any-secret', { audience: 'access' });
    const { payload } = authenticating(token);

    const context = await createBoardHooks({ api: fakeApi(), logger: quiet }).onAuthenticate(
      payload,
    );

    expect(context).toEqual({ role: 'editor', userId: USER, workspaceId: WORKSPACE });
  });

  it.each(['viewer', 'commenter'] as const)('gives a %s a read-only connection', async (role) => {
    const api = fakeApi({ access: vi.fn().mockResolvedValue(access(role)) });
    const { payload, connectionConfig } = authenticating('user-token');

    await createBoardHooks({ api, logger: quiet }).onAuthenticate(payload);

    expect(connectionConfig.readOnly).toBe(true);
  });

  it.each([
    [401, 'unauthorized'],
    [403, 'forbidden'],
    [404, 'not-found'],
    [503, 'unavailable'],
  ] as const)('turns a %d from the API into "%s"', async (status, reason) => {
    const api = fakeApi({ access: vi.fn().mockRejectedValue(new ApiFailure(status, '/x')) });

    const refused = createBoardHooks({ api, logger: quiet })
      .onAuthenticate(authenticating('user-token').payload)
      .catch((error: unknown) => error);

    await expect(refused).resolves.toBeInstanceOf(ConnectionRefused);
    expect(((await refused) as ConnectionRefused).reason).toBe(reason);
  });

  it('refuses a name that is not a board id without asking the API', async () => {
    const api = fakeApi();

    const refused = createBoardHooks({ api, logger: quiet })
      .onAuthenticate(authenticating('user-token', 'not-a-board').payload)
      .catch((error: unknown) => error);

    expect(((await refused) as ConnectionRefused).reason).toBe('not-found');
    expect(api.access).not.toHaveBeenCalled();
  });
});

describe('loading and storing', () => {
  it('hands the stored bytes back for Hocuspocus to apply', async () => {
    const api = fakeApi();

    const bytes = await createBoardHooks({ api, logger: quiet }).onLoadDocument({
      documentName: BOARD,
    } as never);

    expect(api.loadDocument).toHaveBeenCalledWith(BOARD);
    expect(bytes).toEqual(new Uint8Array([1, 2, 3]));
  });

  it('stores the whole state, so a merge on the other side is idempotent', async () => {
    const api = fakeApi();
    const document = new Y.Doc();
    document.getMap('elements').set('a', 'note');

    await createBoardHooks({ api, logger: quiet }).onStoreDocument(storing(document));

    const [, update] = vi.mocked(api.saveDocument).mock.calls[0]!;
    const restored = new Y.Doc();
    Y.applyUpdate(restored, update);
    expect(restored.getMap('elements').get('a')).toBe('note');
  });

  it('retries a store the API refused, and lands it', async () => {
    const saveDocument = vi
      .fn()
      .mockRejectedValueOnce(new ApiFailure(503, '/x'))
      .mockResolvedValueOnce(undefined);
    const api = fakeApi({ saveDocument });
    const logger = { warn: vi.fn(), error: vi.fn() };

    await createBoardHooks({ api, logger, retryDelaysMs: [0, 0] }).onStoreDocument(
      storing(new Y.Doc()),
    );

    expect(saveDocument).toHaveBeenCalledTimes(2);
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('gives up after the retries, loudly, so the document stays in memory', async () => {
    const saveDocument = vi.fn().mockRejectedValue(new ApiFailure(503, '/x'));
    const api = fakeApi({ saveDocument });
    const logger = { warn: vi.fn(), error: vi.fn() };

    await expect(
      createBoardHooks({ api, logger, retryDelaysMs: [0, 0] }).onStoreDocument(
        storing(new Y.Doc()),
      ),
    ).rejects.toBeInstanceOf(ApiFailure);

    expect(saveDocument).toHaveBeenCalledTimes(3);
    expect(logger.error).toHaveBeenCalledTimes(1);
  });
});
