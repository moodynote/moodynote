import {
  shareLinkListSchema,
  shareLinkSchema,
  sharePath,
  workspaceShareLinkListSchema,
  type BoardId,
  type ShareLink,
  type ShareLinkId,
  type WorkspaceId,
} from '@moodynote/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { apiRequest } from '../../lib/api-client';

export const shareAddress = (link: Pick<ShareLink, 'token'>): string =>
  `${window.location.origin}${sharePath(link.token)}`;

const boardKey = (boardId: BoardId | undefined) => ['shares', 'board', boardId] as const;
const workspaceKey = (workspaceId: WorkspaceId | undefined) =>
  ['shares', 'workspace', workspaceId] as const;

export const useBoardShares = (boardId: BoardId | undefined, enabled: boolean) =>
  useQuery({
    queryKey: boardKey(boardId),
    enabled: enabled && boardId !== undefined,
    queryFn: ({ signal }) =>
      apiRequest(`/boards/${boardId ?? ''}/shares`, { schema: shareLinkListSchema, signal }),
  });

export const useWorkspaceShares = (workspaceId: WorkspaceId | undefined) =>
  useQuery({
    queryKey: workspaceKey(workspaceId),
    enabled: workspaceId !== undefined,
    queryFn: ({ signal }) =>
      apiRequest(`/workspaces/${workspaceId ?? ''}/shares`, {
        schema: workspaceShareLinkListSchema,
        signal,
      }),
  });

export const useCreateShare = (boardId: BoardId | undefined) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { password: string | null; expiresAt: string | null }) =>
      apiRequest(`/boards/${boardId ?? ''}/shares`, {
        method: 'POST',
        body: input,
        schema: shareLinkSchema,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['shares'] }),
  });
};

export const useRevokeShare = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ boardId, id }: { boardId: BoardId; id: ShareLinkId }) =>
      apiRequest(`/boards/${boardId}/shares/${id}`, { method: 'DELETE', schema: z.unknown() }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['shares'] }),
  });
};
