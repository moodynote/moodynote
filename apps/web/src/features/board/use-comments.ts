import {
  commentSchema,
  type CommentBody,
  type BoardId,
  type CommentId,
  type ElementId,
} from '@moodynote/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { apiRequest } from '../../lib/api-client';

const commentListSchema = z.array(commentSchema);

export const useComments = (boardId: BoardId | undefined) =>
  useQuery({
    queryKey: ['comments', boardId],
    enabled: boardId !== undefined,
    queryFn: ({ signal }) =>
      apiRequest(`/boards/${boardId ?? ''}/comments`, { schema: commentListSchema, signal }),
  });

export const useCommentActions = (boardId: BoardId | undefined) => {
  const queryClient = useQueryClient();
  const commentsPath = `/boards/${boardId ?? ''}/comments`;
  const refetchComments = () => queryClient.invalidateQueries({ queryKey: ['comments', boardId] });

  const post = useMutation({
    mutationFn: ({
      elementId,
      body,
      parentCommentId,
    }: {
      elementId: ElementId;
      body: CommentBody;
      parentCommentId: CommentId | null;
    }) =>
      apiRequest(commentsPath, {
        method: 'POST',
        body: { elementId, body, parentCommentId },
        schema: commentSchema,
      }),
    onSuccess: refetchComments,
  });

  const edit = useMutation({
    mutationFn: ({ id, body }: { id: CommentId; body: CommentBody }) =>
      apiRequest(`${commentsPath}/${id}`, {
        method: 'PATCH',
        body: { body },
        schema: commentSchema,
      }),
    onSuccess: refetchComments,
  });

  const remove = useMutation({
    mutationFn: (id: CommentId) =>
      apiRequest(`${commentsPath}/${id}`, { method: 'DELETE', schema: z.unknown() }),
    onSuccess: refetchComments,
  });

  const resolve = useMutation({
    mutationFn: ({ id, resolved }: { id: CommentId; resolved: boolean }) =>
      apiRequest(`${commentsPath}/${id}/${resolved ? 'resolve' : 'reopen'}`, {
        method: 'POST',
        schema: z.unknown(),
      }),
    onSuccess: refetchComments,
  });

  return { post, edit, remove, resolve };
};
