import { shortcutsSchema, type BoardId, type WorkspaceId } from '@moodynote/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { z } from 'zod';
import { apiRequest } from '../../lib/api-client';

// Under the workspaces key, so invalidating the workspaces refreshes the shortcuts too.
const SHORTCUTS_KEY = ['workspaces', 'shortcuts'] as const;

export const useShortcuts = () =>
  useQuery({
    queryKey: SHORTCUTS_KEY,
    queryFn: ({ signal }) => apiRequest('/me/shortcuts', { schema: shortcutsSchema, signal }),
  });

export const useMarkOpened = (boardId: BoardId | undefined) => {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (boardId === undefined) return;
    apiRequest(`/boards/${boardId}/opened`, { method: 'POST', schema: z.unknown() })
      .then(() => queryClient.invalidateQueries({ queryKey: SHORTCUTS_KEY }))
      .catch(() => undefined);
  }, [boardId, queryClient]);
};

export const useToggleFavorite = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      target,
      favorite,
    }: {
      target: { boardId: BoardId } | { workspaceId: WorkspaceId };
      favorite: boolean;
    }) =>
      apiRequest(
        'boardId' in target
          ? `/boards/${target.boardId}/favorite`
          : `/workspaces/${target.workspaceId}/favorite`,
        { method: favorite ? 'PUT' : 'DELETE', schema: z.unknown() },
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: SHORTCUTS_KEY }),
  });
};
