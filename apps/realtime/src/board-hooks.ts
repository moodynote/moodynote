import { boardIdSchema, hasWorkspaceRole, type BoardId } from '@moodynote/shared-types';
import type {
  onAuthenticatePayload,
  onLoadDocumentPayload,
  onStoreDocumentPayload,
} from '@hocuspocus/server';
import { decode } from 'jsonwebtoken';
import * as Y from 'yjs';
import { ApiFailure, type BoardApi } from './api-client';

/** Hocuspocus sends the reason to the client as the permission-denied message. */
export type RefusalReason = 'unauthorized' | 'forbidden' | 'not-found' | 'unavailable';

export class ConnectionRefused extends Error {
  readonly reason: RefusalReason;

  constructor(reason: RefusalReason) {
    super(`Connection refused: ${reason}`);
    this.name = 'ConnectionRefused';
    this.reason = reason;
  }
}

export type ConnectionContext = {
  role: string;
  /** Null for a token without a subject. */
  userId: string | null;
  workspaceId: string | null;
};

// Not verified here: the API verified this token on the access route just before.
const decodeTokenSubject = (token: string): string | null => {
  const claims = decode(token);
  return claims !== null && typeof claims === 'object' && typeof claims.sub === 'string'
    ? claims.sub
    : null;
};

export type BoardHooksOptions = {
  api: BoardApi;
  logger: {
    warn: (fields: Record<string, unknown>, message: string) => void;
    error: (fields: Record<string, unknown>, message: string) => void;
  };
  retryDelaysMs?: readonly number[];
};

const DEFAULT_RETRY_DELAYS_MS = [500, 1_000, 2_000, 4_000] as const;

const refusalFor = (error: unknown): ConnectionRefused => {
  if (error instanceof ApiFailure) {
    if (error.status === 401) return new ConnectionRefused('unauthorized');
    if (error.status === 403) return new ConnectionRefused('forbidden');
    if (error.status === 404) return new ConnectionRefused('not-found');
  }
  return new ConnectionRefused('unavailable');
};

// Refused as not found, like another user's board, so a guesser learns nothing about valid ids.
const parseBoardId = (documentName: string): BoardId => {
  const parsed = boardIdSchema.safeParse(documentName);
  if (!parsed.success) throw new ConnectionRefused('not-found');
  return parsed.data;
};

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export const createBoardHooks = ({
  api,
  logger,
  retryDelaysMs = DEFAULT_RETRY_DELAYS_MS,
}: BoardHooksOptions) => ({
  async onAuthenticate({
    token,
    documentName,
    connectionConfig,
  }: onAuthenticatePayload<ConnectionContext>): Promise<ConnectionContext> {
    const boardId = parseBoardId(documentName);

    let access;
    try {
      access = await api.access(boardId, token);
    } catch (error) {
      const refusal = refusalFor(error);
      if (refusal.reason === 'unavailable') {
        logger.error({ boardId, error }, 'Could not ask the API who is opening a board');
      }
      throw refusal;
    }

    // Hocuspocus drops a read-only connection's updates on the server, whatever the client claims.
    connectionConfig.readOnly = !hasWorkspaceRole(access.role, 'editor');
    return {
      role: access.role,
      userId: decodeTokenSubject(token),
      workspaceId: access.workspaceId,
    };
  },

  // Hocuspocus applies the returned update to the document itself.
  async onLoadDocument({ documentName }: onLoadDocumentPayload): Promise<Uint8Array> {
    return api.loadDocument(parseBoardId(documentName));
  },

  async onStoreDocument({ document, documentName }: onStoreDocumentPayload): Promise<void> {
    const boardId = parseBoardId(documentName);
    // The whole state, which the API merges, so storing it again is idempotent.
    const state = Y.encodeStateAsUpdate(document);

    for (let attempt = 0; ; attempt += 1) {
      try {
        await api.saveDocument(boardId, state);
        return;
      } catch (error) {
        const delay = retryDelaysMs[attempt];
        if (delay === undefined) {
          logger.error({ boardId, error, attempts: attempt + 1 }, 'Could not store a board');
          // Hocuspocus keeps a document whose store threw in memory and retries on the next change.
          throw error;
        }
        logger.warn({ boardId, error, attempt: attempt + 1 }, 'Storing a board failed, retrying');
        await wait(delay);
      }
    }
  },
});

export type BoardHooks = ReturnType<typeof createBoardHooks>;
