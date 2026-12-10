import {
  trashedBoardSchema,
  trashedWorkspaceSchema,
  type BoardId,
  type WorkspaceId,
} from '@moodynote/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { ApiRequestError, apiRequest } from '../../lib/api-client';

const trashedBoardsKey = (workspaceId: WorkspaceId | undefined) => ['trash', 'boards', workspaceId];
const TRASHED_WORKSPACES_KEY = ['trash', 'workspaces'];

export const useBoardTrash = (workspaceId: WorkspaceId | undefined) =>
  useQuery({
    queryKey: trashedBoardsKey(workspaceId),
    enabled: workspaceId !== undefined,
    queryFn: ({ signal }) =>
      apiRequest(`/workspaces/${workspaceId ?? ''}/trash/boards`, {
        schema: z.array(trashedBoardSchema),
        signal,
      }),
  });

const useBoardTrashMutation = (
  workspaceId: WorkspaceId | undefined,
  request: (boardId: BoardId) => Promise<unknown>,
) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (boardIds: readonly BoardId[]) => {
      for (const boardId of boardIds) await request(boardId);
    },
    onSettled: async () => {
      await queryClient.invalidateQueries({ queryKey: trashedBoardsKey(workspaceId) });
      await queryClient.invalidateQueries({ queryKey: ['boards', workspaceId] });
    },
  });
};

export const useRestoreBoards = (workspaceId: WorkspaceId | undefined) =>
  useBoardTrashMutation(workspaceId, (boardId) =>
    apiRequest(`/workspaces/${workspaceId ?? ''}/trash/boards/${boardId}/restore`, {
      method: 'POST',
      schema: z.unknown(),
    }),
  );

export const usePurgeBoards = (workspaceId: WorkspaceId | undefined) =>
  useBoardTrashMutation(workspaceId, (boardId) =>
    apiRequest(`/workspaces/${workspaceId ?? ''}/trash/boards/${boardId}`, {
      method: 'DELETE',
      schema: z.unknown(),
    }).catch((error: unknown) => {
      // A 404 means the board was already purged along with one earlier in the batch.
      if (!(error instanceof ApiRequestError && error.status === 404)) throw error;
    }),
  );

export const useWorkspaceTrash = () =>
  useQuery({
    queryKey: TRASHED_WORKSPACES_KEY,
    queryFn: ({ signal }) =>
      apiRequest('/admin/trash/workspaces', { schema: z.array(trashedWorkspaceSchema), signal }),
  });

const useWorkspaceTrashMutation = (request: (workspaceId: WorkspaceId) => Promise<unknown>) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: request,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: TRASHED_WORKSPACES_KEY });
      await queryClient.invalidateQueries({ queryKey: ['workspaces'] });
    },
  });
};

export const useRestoreWorkspace = () =>
  useWorkspaceTrashMutation((workspaceId) =>
    apiRequest(`/admin/trash/workspaces/${workspaceId}/restore`, {
      method: 'POST',
      schema: z.unknown(),
    }),
  );

export const usePurgeWorkspace = () =>
  useWorkspaceTrashMutation((workspaceId) =>
    apiRequest(`/admin/trash/workspaces/${workspaceId}`, { method: 'DELETE', schema: z.unknown() }),
  );
