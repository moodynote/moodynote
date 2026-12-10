import { templateOf } from '@moodynote/board-doc';
import {
  boardTemplateSchema,
  type ElementId,
  type TemplateId,
  type WorkspaceId,
} from '@moodynote/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Y from 'yjs';
import { z } from 'zod';
import { apiRequest, apiRequestBytes, apiUploadBytes } from '../../lib/api-client';
import { readElements, type CanvasElement } from '../board/canvas/elements';
import { placeChildren } from '../board/canvas/frames';

const templatesQueryKey = (workspaceId: WorkspaceId | undefined) => [
  'workspace',
  workspaceId,
  'templates',
];
const templatesPath = (workspaceId: WorkspaceId | undefined) =>
  `/workspaces/${workspaceId ?? ''}/templates`;

export const useTemplates = (workspaceId: WorkspaceId | undefined) =>
  useQuery({
    queryKey: templatesQueryKey(workspaceId),
    enabled: workspaceId !== undefined,
    queryFn: ({ signal }) =>
      apiRequest(templatesPath(workspaceId), { schema: z.array(boardTemplateSchema), signal }),
  });

// A template's content never changes once saved; only its name does.
export const useTemplateCards = (workspaceId: WorkspaceId | undefined, id: TemplateId) =>
  useQuery({
    queryKey: ['template-cards', workspaceId, id],
    enabled: workspaceId !== undefined,
    staleTime: Infinity,
    queryFn: async ({ signal }): Promise<CanvasElement[]> => {
      const bytes = await apiRequestBytes(`${templatesPath(workspaceId)}/${id}/content`, {
        signal,
      });
      const doc = new Y.Doc();
      Y.applyUpdate(doc, bytes);
      return placeChildren(readElements(doc));
    },
  });

export const useSaveTemplate = (workspaceId: WorkspaceId | undefined) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      doc,
      frameId,
      name,
    }: {
      doc: Y.Doc;
      frameId: ElementId | null;
      name: string;
    }) => {
      const searchParams = new URLSearchParams({
        name,
        kind: frameId === null ? 'board' : 'frame',
      });
      return apiUploadBytes(
        `${templatesPath(workspaceId)}?${searchParams.toString()}`,
        Y.encodeStateAsUpdate(templateOf(doc, frameId)),
        boardTemplateSchema,
      );
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: templatesQueryKey(workspaceId) }),
  });
};

export const useRenameTemplate = (workspaceId: WorkspaceId | undefined) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, name }: { id: TemplateId; name: string }) =>
      apiRequest(`${templatesPath(workspaceId)}/${id}`, {
        method: 'PATCH',
        body: { name },
        schema: boardTemplateSchema,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: templatesQueryKey(workspaceId) }),
  });
};

export const useDeleteTemplate = (workspaceId: WorkspaceId | undefined) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: TemplateId) =>
      apiRequest(`${templatesPath(workspaceId)}/${id}`, {
        method: 'DELETE',
        schema: z.unknown(),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: templatesQueryKey(workspaceId) }),
  });
};
