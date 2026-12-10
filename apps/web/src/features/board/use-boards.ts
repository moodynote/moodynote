import {
  boardBreadcrumbEntrySchema,
  boardDeletionImpactSchema,
  boardSchema,
  type BoardId,
  type TemplateRef,
  type WorkspaceId,
} from '@moodynote/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { ApiRequestError, apiRequest } from '../../lib/api-client';

export const boardListSchema = z.array(boardSchema);
const breadcrumbSchema = z.array(boardBreadcrumbEntrySchema);

export const useBoards = (workspaceId: WorkspaceId | undefined) =>
  useQuery({
    queryKey: ['boards', workspaceId],
    enabled: workspaceId !== undefined,
    queryFn: ({ signal }) =>
      apiRequest(`/boards?workspaceId=${workspaceId ?? ''}`, { schema: boardListSchema, signal }),
  });

export const useBoard = (boardId: BoardId | undefined) =>
  useQuery({
    queryKey: ['board', boardId],
    enabled: boardId !== undefined,
    queryFn: ({ signal }) =>
      apiRequest(`/boards/${boardId ?? ''}`, { schema: boardSchema, signal }),
  });

// Root first, this board last.
export const useBreadcrumb = (boardId: BoardId | undefined) =>
  useQuery({
    queryKey: ['breadcrumb', boardId],
    enabled: boardId !== undefined,
    retry: (failureCount, error) =>
      failureCount < 1 && !(error instanceof ApiRequestError && error.status < 500),
    queryFn: ({ signal }) =>
      apiRequest(`/boards/${boardId ?? ''}/breadcrumb`, { schema: breadcrumbSchema, signal }),
  });

// The Container is placed only after this resolves: an element cannot point at a missing board.
export const useCreateBoard = (workspaceId: WorkspaceId | undefined) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      title,
      parentBoardId,
      template,
    }: {
      title: string;
      parentBoardId: BoardId;
      template: TemplateRef | null;
    }) =>
      apiRequest('/boards', {
        method: 'POST',
        body: { parentBoardId, title, ...(template === null ? {} : { template }) },
        schema: boardSchema,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['boards', workspaceId] }),
  });
};

export const useRenameBoard = (workspaceId: WorkspaceId | undefined) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ boardId, title }: { boardId: BoardId; title: string }) =>
      apiRequest(`/boards/${boardId}`, { method: 'PATCH', body: { title }, schema: boardSchema }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['boards', workspaceId] });
      await queryClient.invalidateQueries({ queryKey: ['breadcrumb'] });
    },
  });
};

export const useSetBoardIcon = (workspaceId: WorkspaceId | undefined) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      boardId,
      ...iconChanges
    }: {
      boardId: BoardId;
      icon?: string | null;
      iconColor?: string | null;
    }) =>
      apiRequest(`/boards/${boardId}`, { method: 'PATCH', body: iconChanges, schema: boardSchema }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['boards', workspaceId] });
      await queryClient.invalidateQueries({ queryKey: ['workspaces'] });
    },
  });
};

export const useSetBoardTags = (workspaceId: WorkspaceId | undefined) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ boardId, tags }: { boardId: BoardId; tags: string[] }) =>
      apiRequest(`/boards/${boardId}`, { method: 'PATCH', body: { tags }, schema: boardSchema }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['boards', workspaceId] });
      await queryClient.invalidateQueries({ queryKey: ['tags', workspaceId] });
    },
  });
};

export const useDeletionImpact = (boardId: BoardId | null) =>
  useQuery({
    queryKey: ['board', boardId, 'deletion-impact'],
    enabled: boardId !== null,
    queryFn: ({ signal }) =>
      apiRequest(`/boards/${boardId ?? ''}/deletion-impact`, {
        schema: boardDeletionImpactSchema,
        signal,
      }),
  });

export const useDeleteBoard = (workspaceId: WorkspaceId | undefined) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (boardId: BoardId) =>
      apiRequest(`/boards/${boardId}`, { method: 'DELETE', schema: z.unknown() }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['boards', workspaceId] }),
  });
};
