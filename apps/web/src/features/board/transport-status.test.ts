import { HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import { describe, expect, it } from 'vitest';
import { ApiRequestError } from '../../lib/api-client';
import {
  INITIAL_TRANSPORT,
  OfflineError,
  RECONNECT,
  boardsChangedIn,
  commentsChangedOn,
  isReadOnly,
  readTransport,
  reduceTransport,
  refusalReasonOf,
  type TransportEvent,
} from './transport-status';

const after = (...events: TransportEvent[]) => events.reduce(reduceTransport, INITIAL_TRANSPORT);

describe('reading the transport', () => {
  it('is loading until the first sync, whatever the socket does meanwhile', () => {
    expect(readTransport(INITIAL_TRANSPORT).status).toBe('loading');
    expect(
      readTransport(
        after(
          { type: 'connection', connection: 'disconnected' },
          { type: 'connection', connection: 'connecting' },
        ),
      ).status,
    ).toBe('loading');
  });

  it('is saving while changes wait on a live socket', () => {
    const reading = readTransport(
      after(
        { type: 'connection', connection: 'connected' },
        { type: 'synced' },
        { type: 'unsynced', count: 2 },
      ),
    );

    expect(reading).toMatchObject({ status: 'ready', isSaving: true, saveError: null });
  });

  it('is not saved while the same changes wait on a dead socket', () => {
    const reading = readTransport(
      after(
        { type: 'connection', connection: 'connected' },
        { type: 'synced' },
        { type: 'unsynced', count: 2 },
        { type: 'connection', connection: 'disconnected' },
      ),
    );

    expect(reading.isSaving).toBe(false);
    expect(reading.saveError).toBeInstanceOf(OfflineError);
  });

  it('says nothing about a dead socket with nothing to send', () => {
    const reading = readTransport(
      after(
        { type: 'connection', connection: 'connected' },
        { type: 'synced' },
        { type: 'unsynced', count: 0 },
        { type: 'connection', connection: 'disconnected' },
      ),
    );

    expect(reading).toMatchObject({ status: 'ready', isSaving: false, saveError: null });
  });

  it('turns a refusal into the error the API would have answered with', () => {
    const reading = readTransport(after({ type: 'refused', reason: 'forbidden' }));

    expect(reading.status).toBe('error');
    expect(reading.error).toBeInstanceOf(ApiRequestError);
    expect((reading.error as ApiRequestError).code).toBe('WORKSPACE_ROLE_INSUFFICIENT');
  });

  it('keeps being ready once synced, through a reconnect', () => {
    const transport = after(
      { type: 'synced' },
      { type: 'connection', connection: 'disconnected' },
      { type: 'connection', connection: 'connecting' },
    );

    expect(readTransport(transport).status).toBe('ready');
  });

  it('reads any word it does not know as the service being unavailable', () => {
    expect(refusalReasonOf('not-found')).toBe('not-found');
    expect(refusalReasonOf('permission-denied')).toBe('unavailable');
  });

  it('does not know whether it may write until the socket has been let in', () => {
    expect(readTransport(INITIAL_TRANSPORT).writable).toBeNull();
    expect(readTransport(after({ type: 'authenticated', writable: false })).writable).toBe(false);
  });

  it('has nothing to save on a socket that takes no writes, live or dead', () => {
    const refused = after(
      { type: 'authenticated', writable: false },
      { type: 'connection', connection: 'connected' },
      { type: 'synced' },
      { type: 'unsynced', count: 3 },
    );

    expect(readTransport(refused)).toMatchObject({ isSaving: false, saveError: null });
    expect(
      readTransport(reduceTransport(refused, { type: 'connection', connection: 'disconnected' })),
    ).toMatchObject({ isSaving: false, saveError: null });
  });

  it('takes the word of a reconnect that changed the scope', () => {
    const demoted = after(
      { type: 'authenticated', writable: true },
      { type: 'synced' },
      { type: 'authenticated', writable: false },
    );

    expect(readTransport(demoted).writable).toBe(false);
  });
});

describe('reconnecting', () => {
  it('is a setting the provider can retry with', async () => {
    const socket = new HocuspocusProviderWebsocket({
      // Nothing listens on this port, so the attempt fails and the provider retries.
      url: 'ws://127.0.0.1:9',
      autoConnect: false,
      ...RECONNECT,
    });
    const attempt = socket.connect();
    await new Promise((resolve) => setTimeout(resolve, 50));
    socket.disconnect();

    await expect(attempt).resolves.toBeUndefined();
    socket.destroy();
  });

  it('waits less than the second it used to', () => {
    expect(RECONNECT.delay).toBeLessThan(1000);
    expect(RECONNECT.minDelay).toBeLessThanOrEqual(RECONNECT.delay);
  });
});

describe('whether the board is only to be looked at', () => {
  it('follows the socket once it has spoken, whatever the role says', () => {
    expect(isReadOnly(false, 'owner')).toBe(true);
    expect(isReadOnly(true, 'viewer')).toBe(false);
  });

  it('lets the role guess until then, so the toolbar does not flash', () => {
    expect(isReadOnly(null, 'viewer')).toBe(true);
    expect(isReadOnly(null, 'commenter')).toBe(true);
    expect(isReadOnly(null, 'editor')).toBe(false);
  });

  it('takes nothing away while neither has said anything', () => {
    expect(isReadOnly(null, null)).toBe(false);
  });
});

describe('what the realtime service says about the boards', () => {
  const WORKSPACE = '44444444-4444-4444-8444-444444444444';

  it('names the workspace whose boards changed', () => {
    expect(
      boardsChangedIn(JSON.stringify({ type: 'boards-changed', workspaceId: WORKSPACE })),
    ).toBe(WORKSPACE);
  });

  it('is nothing for any other message, or nonsense', () => {
    expect(boardsChangedIn(JSON.stringify({ type: 'other', workspaceId: WORKSPACE }))).toBeNull();
    expect(
      boardsChangedIn(JSON.stringify({ type: 'boards-changed', workspaceId: 'nope' })),
    ).toBeNull();
    expect(boardsChangedIn('not json')).toBeNull();
  });
});

describe('a message that the comments changed', () => {
  const BOARD = '01a03f32-0000-7000-8000-000000000001';

  it('names the board whose comments changed', () => {
    expect(commentsChangedOn(JSON.stringify({ type: 'comments-changed', boardId: BOARD }))).toBe(
      BOARD,
    );
  });

  it('is nothing for any other message, or nonsense', () => {
    expect(
      commentsChangedOn(JSON.stringify({ type: 'boards-changed', boardId: BOARD })),
    ).toBeNull();
    expect(commentsChangedOn(JSON.stringify({ type: 'comments-changed', boardId: 1 }))).toBeNull();
    expect(commentsChangedOn('{')).toBeNull();
  });
});
