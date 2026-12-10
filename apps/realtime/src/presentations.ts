import type { Connection, Document } from '@hocuspocus/server';
import {
  presentRequestSchema,
  type MovedMessage,
  type PresentationMessage,
  type PresentRequest,
} from '@moodynote/shared-types';
import type { ConnectionContext } from './board-hooks';

export const PRESENTER_GRACE_MS = 10_000;

type Presenting = { userId: string; boardId: string };

export type Presentations = {
  connected: (connection: Connection, boardId: string) => void;
  stateless: (document: Document, connection: Connection, payload: string) => void;
  disconnected: (context: ConnectionContext) => void;
};

const contextOf = (connection: Connection): ConnectionContext =>
  connection.context as ConnectionContext;

const parsePresentRequest = (payload: string): PresentRequest | null => {
  try {
    const parsed = presentRequestSchema.safeParse(JSON.parse(payload));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
};

export const createPresentations = ({
  documents,
  graceMs = PRESENTER_GRACE_MS,
  later = (run, ms) => {
    setTimeout(run, ms).unref();
  },
}: {
  documents: () => Iterable<Document>;
  graceMs?: number;
  later?: (run: () => void, ms: number) => void;
}): Presentations => {
  // In memory only: after a restart the presenter's screen announces itself again on reconnect.
  const presenterByWorkspace = new Map<string, Presenting>();

  const messageFor = (workspaceId: string): string => {
    const presenting = presenterByWorkspace.get(workspaceId);
    const message: PresentationMessage = {
      type: 'presentation',
      workspaceId: workspaceId as PresentationMessage['workspaceId'],
      presenterId: (presenting?.userId ?? null) as PresentationMessage['presenterId'],
      boardId: (presenting?.boardId ?? null) as PresentationMessage['boardId'],
    };
    return JSON.stringify(message);
  };

  const tellWorkspace = (workspaceId: string): void => {
    const message = messageFor(workspaceId);
    for (const document of documents()) {
      const inWorkspace = document
        .getConnections()
        .some((connection) => contextOf(connection).workspaceId === workspaceId);
      if (inWorkspace) document.broadcastStateless(message);
    }
  };

  const isOnAnyBoard = (userId: string, workspaceId: string): boolean => {
    for (const document of documents()) {
      for (const connection of document.getConnections()) {
        const context = contextOf(connection);
        if (context.userId === userId && context.workspaceId === workspaceId) return true;
      }
    }
    return false;
  };

  return {
    connected: (connection, boardId) => {
      const { userId, workspaceId } = contextOf(connection);
      if (workspaceId === null) return;
      // Sent even when nobody presents, so a screen that missed the end stops following.
      connection.sendStateless(messageFor(workspaceId));
      if (userId === null) return;

      const moved: MovedMessage = {
        type: 'moved',
        userId: userId as MovedMessage['userId'],
        boardId: boardId as MovedMessage['boardId'],
      };
      const message = JSON.stringify(moved);
      for (const document of documents()) {
        if (document.name === boardId) continue;
        const inWorkspace = document
          .getConnections()
          .some((other) => contextOf(other).workspaceId === workspaceId);
        if (inWorkspace) document.broadcastStateless(message);
      }
    },

    stateless: (document, connection, payload) => {
      // The sender is the socket's own user and workspace, never what the message claims.
      const { userId, workspaceId } = contextOf(connection);
      const request = parsePresentRequest(payload);
      if (userId === null || workspaceId === null || request === null) return;

      if (request.on) {
        presenterByWorkspace.set(workspaceId, { userId, boardId: document.name });
        tellWorkspace(workspaceId);
        return;
      }

      if (presenterByWorkspace.get(workspaceId)?.userId !== userId) return;
      presenterByWorkspace.delete(workspaceId);
      tellWorkspace(workspaceId);
    },

    disconnected: ({ userId, workspaceId }) => {
      if (userId === null || workspaceId === null) return;
      if (presenterByWorkspace.get(workspaceId)?.userId !== userId) return;
      later(() => {
        if (presenterByWorkspace.get(workspaceId)?.userId !== userId) return;
        if (isOnAnyBoard(userId, workspaceId)) return;
        presenterByWorkspace.delete(workspaceId);
        tellWorkspace(workspaceId);
      }, graceMs);
    },
  };
};
