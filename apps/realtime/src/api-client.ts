import { boardAccessSchema, type BoardAccess, type BoardId } from '@moodynote/shared-types';

export class ApiFailure extends Error {
  readonly status: number;

  constructor(status: number, path: string) {
    super(`API answered ${status} to ${path}`);
    this.name = 'ApiFailure';
    this.status = status;
  }
}

export type BoardApi = {
  access: (boardId: BoardId, accessToken: string) => Promise<BoardAccess>;
  loadDocument: (boardId: BoardId) => Promise<Uint8Array>;
  /** Merges the update onto the stored document rather than replacing it. */
  saveDocument: (boardId: BoardId, update: Uint8Array) => Promise<void>;
};

export type BoardApiOptions = {
  baseUrl: string;
  /** Mints a fresh service token for each internal request. */
  signServiceToken: () => string;
  fetch?: typeof fetch;
};

export const createBoardApi = ({
  baseUrl,
  signServiceToken,
  fetch: send = fetch,
}: BoardApiOptions): BoardApi => {
  const root = baseUrl.replace(/\/+$/, '');

  const request = async (
    path: string,
    init: RequestInit & { token: string },
  ): Promise<Response> => {
    const { token, ...rest } = init;
    const response = await send(`${root}/api${path}`, {
      ...rest,
      headers: { ...rest.headers, authorization: `Bearer ${token}` },
    });
    if (!response.ok) throw new ApiFailure(response.status, path);
    return response;
  };

  return {
    access: async (boardId, accessToken) => {
      const response = await request(`/boards/${boardId}/access`, { token: accessToken });
      return boardAccessSchema.parse(await response.json());
    },

    loadDocument: async (boardId) => {
      const response = await request(`/internal/boards/${boardId}/doc`, {
        token: signServiceToken(),
      });
      return new Uint8Array(await response.arrayBuffer());
    },

    saveDocument: async (boardId, update) => {
      await request(`/internal/boards/${boardId}/doc`, {
        method: 'PUT',
        token: signServiceToken(),
        headers: { 'content-type': 'application/octet-stream' },
        // Copied into a fresh buffer: a view over a shared buffer is not a body fetch accepts.
        body: new Uint8Array(update),
      });
    },
  };
};
