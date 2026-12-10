import { trashedCardSchema, type BoardId, type ElementId } from '@moodynote/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { create } from 'zustand';
import { apiRequest } from '../../lib/api-client';
import { useHistoryPanel } from './use-versions';

export const useTrashPanel = create<{ open: boolean; setOpen: (open: boolean) => void }>(
  (setState) => ({
    open: false,
    setOpen: (open) => {
      if (open) useHistoryPanel.getState().setOpen(false);
      setState({ open });
    },
  }),
);

const trashCardsQueryKey = (boardId: BoardId | undefined) => ['trash', 'cards', boardId] as const;

export const useCardTrash = (boardId: BoardId | undefined, enabled: boolean) =>
  useQuery({
    queryKey: trashCardsQueryKey(boardId),
    enabled: enabled && boardId !== undefined,
    queryFn: ({ signal }) =>
      apiRequest(`/boards/${boardId ?? ''}/trash`, {
        schema: z.array(trashedCardSchema),
        signal,
      }),
  });

export const usePurgeCards = (boardId: BoardId | undefined) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ids: ElementId[]) =>
      apiRequest(`/boards/${boardId ?? ''}/trash/purge`, {
        method: 'POST',
        body: { ids },
        schema: z.unknown(),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: trashCardsQueryKey(boardId) }),
  });
};

export const useInvalidateCardTrash = (boardId: BoardId | undefined) => {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: trashCardsQueryKey(boardId) });
};
