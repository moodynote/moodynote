import { Server } from '@hocuspocus/server';
import {
  accessChangedSchema,
  boardsChangedSchema,
  commentsChangedSchema,
  notificationsChangedSchema,
  type BoardsChangedMessage,
} from '@moodynote/shared-types';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { z } from 'zod';
import type { BoardHooks, ConnectionContext } from './board-hooks';
import { createPresentations } from './presentations';

// The close Hocuspocus itself sends to ask a client to reconnect.
const RESET_CONNECTION = { code: 4205, reason: 'Reset Connection' } as const;

// Outside /realtime, the only prefix a proxy should forward; the API token guards them as well.
const ACCESS_CHANGED_ROUTE = '/internal/access-changed';
const BOARDS_CHANGED_ROUTE = '/internal/boards-changed';
const COMMENTS_CHANGED_ROUTE = '/internal/comments-changed';
const NOTIFICATIONS_CHANGED_ROUTE = '/internal/notifications-changed';

const MAX_BODY_BYTES = 512 * 1024;

export type RealtimeServerOptions = {
  hooks: BoardHooks;
  version: string;
  acceptsApiToken: (token: string) => boolean;
  onReset?: (users: number, sockets: number) => void;
  onBoardsChanged?: (boards: number, sockets: number) => void;
  onCommentsChanged?: (sockets: number) => void;
  onNotificationsChanged?: (users: number, sockets: number) => void;
  debounceMs?: number;
  maxDebounceMs?: number;
};

export type RealtimeServer = {
  listen: (port: number, address: string) => Promise<void>;
  /** The port actually bound, which differs from the one asked for when that was 0. */
  port: () => number;
  documentsCount: () => number;
  connectionsCount: () => number;
  /** Stores every pending document and closes every socket. */
  destroy: () => Promise<void>;
};

const readBody = (request: IncomingMessage): Promise<string | null> =>
  new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;
    request.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        resolve(null);
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    request.on('error', () => resolve(null));
  });

const parse = <T>(schema: z.ZodType<T>, body: string | null): T | null => {
  if (body === null) return null;
  try {
    const parsed = schema.safeParse(JSON.parse(body));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
};

const answer = (response: ServerResponse, status: number, body?: unknown): void => {
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(body === undefined ? undefined : JSON.stringify(body));
};

export const createRealtimeServer = ({
  hooks,
  version,
  acceptsApiToken,
  onReset,
  onBoardsChanged,
  onCommentsChanged,
  onNotificationsChanged,
  debounceMs = 2_000,
  maxDebounceMs = 10_000,
}: RealtimeServerOptions): RealtimeServer => {
  // Reads the documents lazily, because the server is created below.
  const presentations = createPresentations({
    documents: () => server.hocuspocus.documents.values(),
  });

  const server = new Server({
    name: 'moodynote',
    quiet: true,
    stopOnSignals: false,
    debounce: debounceMs,
    maxDebounce: maxDebounceMs,
    ...hooks,
    connected: ({ connection, documentName }) => {
      presentations.connected(connection, documentName);
      return Promise.resolve();
    },
    onStateless: ({ document, connection, payload }) => {
      presentations.stateless(document, connection, payload);
      return Promise.resolve();
    },
    onDisconnect: ({ context }) => {
      presentations.disconnected(context as ConnectionContext);
      return Promise.resolve();
    },
    // Hocuspocus ties an awareness client to a socket only the first time it sees it, so a reset
    // socket coming back with the same client would leave it orphaned, never removed on close.
    beforeHandleAwareness: ({ document, connection, states }) => {
      if (connection !== undefined) {
        const clientIds = document.getClients(connection);
        for (const clientId of states.keys()) clientIds.add(clientId);
      }
      return Promise.resolve();
    },
  });

  // The provider reconnects by itself and authenticates again with the new role.
  const resetUserConnections = (userIds: ReadonlySet<string>): number => {
    let reset = 0;
    for (const document of server.hocuspocus.documents.values()) {
      for (const connection of document.getConnections()) {
        const { userId } = connection.context as ConnectionContext;
        if (userId === null || !userIds.has(userId)) continue;
        // Read-only first, so no update is taken on the old role while the socket closes.
        connection.readOnly = true;
        connection.webSocket.close(RESET_CONNECTION.code, RESET_CONNECTION.reason);
        reset += 1;
      }
    }
    return reset;
  };

  const tellBoardsChanged = (workspaceId: string, boardIds: ReadonlySet<string>): number => {
    const message: BoardsChangedMessage = {
      type: 'boards-changed',
      workspaceId: workspaceId as BoardsChangedMessage['workspaceId'],
    };
    let told = 0;
    for (const [boardId, document] of server.hocuspocus.documents) {
      if (!boardIds.has(boardId)) continue;
      document.broadcastStateless(JSON.stringify(message));
      told += document.getConnectionsCount();
    }
    return told;
  };

  const tellCommentsChanged = (boardId: string): number => {
    const document = server.hocuspocus.documents.get(boardId);
    if (document === undefined) return 0;
    document.broadcastStateless(JSON.stringify({ type: 'comments-changed', boardId }));
    return document.getConnectionsCount();
  };

  const tellNotificationsChanged = (userIds: ReadonlySet<string>): number => {
    const message = JSON.stringify({ type: 'notifications-changed' });
    let told = 0;
    for (const document of server.hocuspocus.documents.values()) {
      for (const connection of document.getConnections()) {
        const { userId } = connection.context as ConnectionContext;
        if (userId === null || !userIds.has(userId)) continue;
        connection.sendStateless(message);
        told += 1;
      }
    }
    return told;
  };

  const handleApiCall = async <T>(
    request: IncomingMessage,
    response: ServerResponse,
    schema: z.ZodType<T>,
    act: (body: T) => Record<string, number>,
  ): Promise<void> => {
    const bearer = request.headers.authorization?.replace(/^Bearer /, '') ?? '';
    if (!acceptsApiToken(bearer)) {
      request.resume();
      answer(response, 401, { error: { code: 'TOKEN_INVALID', message: 'Not the API' } });
      return;
    }

    const body = parse(schema, await readBody(request));
    if (body === null) {
      answer(response, 400, { error: { code: 'VALIDATION_FAILED', message: 'Unexpected body' } });
      return;
    }

    answer(response, 200, act(body));
  };

  const route = (request: IncomingMessage, response: ServerResponse): void => {
    if (request.method === 'POST' && request.url === ACCESS_CHANGED_ROUTE) {
      void handleApiCall(request, response, accessChangedSchema, ({ userIds }) => {
        const reset = resetUserConnections(new Set(userIds));
        onReset?.(userIds.length, reset);
        return { reset };
      });
      return;
    }

    if (request.method === 'POST' && request.url === BOARDS_CHANGED_ROUTE) {
      void handleApiCall(request, response, boardsChangedSchema, ({ workspaceId, boardIds }) => {
        const told = tellBoardsChanged(workspaceId, new Set(boardIds));
        onBoardsChanged?.(boardIds.length, told);
        return { told };
      });
      return;
    }

    if (request.method === 'POST' && request.url === COMMENTS_CHANGED_ROUTE) {
      void handleApiCall(request, response, commentsChangedSchema, ({ boardId }) => {
        const told = tellCommentsChanged(boardId);
        onCommentsChanged?.(told);
        return { told };
      });
      return;
    }

    if (request.method === 'POST' && request.url === NOTIFICATIONS_CHANGED_ROUTE) {
      void handleApiCall(request, response, notificationsChangedSchema, ({ userIds }) => {
        const told = tellNotificationsChanged(new Set(userIds));
        onNotificationsChanged?.(userIds.length, told);
        return { told };
      });
      return;
    }

    if (request.url === '/health' || request.url === '/realtime/health') {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(
        JSON.stringify({
          status: 'ok',
          service: 'realtime',
          version,
          uptimeSeconds: Math.floor(process.uptime()),
          documents: server.hocuspocus.getDocumentsCount(),
          connections: server.hocuspocus.getConnectionsCount(),
        }),
      );
      return;
    }

    response.writeHead(404, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Unknown route' } }));
  };

  // Replaces the Hocuspocus welcome page; the upgrade listener that carries the sockets stays.
  server.httpServer.removeAllListeners('request');
  server.httpServer.on('request', route);

  return {
    listen: async (port, address) => {
      // Hocuspocus listen() treats port 0 as missing and falls back to 80, so set the configuration.
      server.configuration.port = port;
      server.configuration.address = address;
      await server.listen();
    },
    port: () => server.address.port,
    documentsCount: () => server.hocuspocus.getDocumentsCount(),
    connectionsCount: () => server.hocuspocus.getConnectionsCount(),
    destroy: () => server.destroy(),
  };
};
