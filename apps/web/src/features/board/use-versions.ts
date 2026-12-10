import {
  boardVersionListSchema,
  boardVersionSchema,
  type BoardId,
  type BoardVersionId,
} from '@moodynote/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { create } from 'zustand';
import { apiRequest, apiRequestBytes, apiUploadBytes } from '../../lib/api-client';

export const useHistoryPanel = create<{ open: boolean; setOpen: (open: boolean) => void }>(
  (setState) => ({
    open: false,
    setOpen: (open) => setState({ open }),
  }),
);

const versionsQueryKey = (boardId: BoardId | undefined) => ['versions', boardId] as const;

export const useVersions = (boardId: BoardId | undefined, enabled: boolean) =>
  useQuery({
    queryKey: versionsQueryKey(boardId),
    queryFn: async ({ signal }) =>
      (
        await apiRequest(`/boards/${boardId ?? ''}/versions`, {
          schema: boardVersionListSchema,
          signal,
        })
      ).versions,
    enabled: boardId !== undefined && enabled,
  });

export const useSaveVersion = (boardId: BoardId | undefined) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ state, label }: { state: Uint8Array; label: string | null }) =>
      apiUploadBytes(
        `/boards/${boardId ?? ''}/versions${label === null ? '' : `?label=${encodeURIComponent(label)}`}`,
        state,
        boardVersionSchema,
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: versionsQueryKey(boardId) }),
  });
};

export const useRenameVersion = (boardId: BoardId | undefined) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ versionId, label }: { versionId: BoardVersionId; label: string }) =>
      apiRequest(`/boards/${boardId ?? ''}/versions/${versionId}`, {
        method: 'PATCH',
        body: { label },
        schema: boardVersionSchema,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: versionsQueryKey(boardId) }),
  });
};

export const useDeleteVersion = (boardId: BoardId | undefined) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (versionId: BoardVersionId) =>
      apiRequest(`/boards/${boardId ?? ''}/versions/${versionId}`, {
        method: 'DELETE',
        schema: z.unknown(),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: versionsQueryKey(boardId) }),
  });
};

export const fetchVersionState = (boardId: BoardId, versionId: BoardVersionId) =>
  apiRequestBytes(`/boards/${boardId}/versions/${versionId}/state`);
