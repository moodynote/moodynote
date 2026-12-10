import {
  workspaceSchema,
  workspaceWithAccessSchema,
  type WorkspaceCreate,
  type WorkspaceId,
  type WorkspaceWithAccess,
} from '@moodynote/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { apiRequest } from '../../lib/api-client';

const workspaceListSchema = z.array(workspaceWithAccessSchema);

export const useWorkspaces = () =>
  useQuery({
    queryKey: ['workspaces'],
    queryFn: ({ signal }) => apiRequest('/workspaces', { schema: workspaceListSchema, signal }),
  });

export const useCreateWorkspace = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: WorkspaceCreate) =>
      apiRequest('/workspaces', { method: 'POST', body: input, schema: workspaceSchema }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['workspaces'] }),
  });
};

export const useDeleteWorkspace = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (workspaceId: WorkspaceId) =>
      apiRequest(`/workspaces/${workspaceId}`, { method: 'DELETE', schema: z.unknown() }),
    onSuccess: () => queryClient.invalidateQueries(),
  });
};

export const useRenameWorkspace = (workspaceId: WorkspaceId) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (name: string) =>
      apiRequest(`/workspaces/${workspaceId}`, {
        method: 'PATCH',
        body: { name },
        schema: workspaceSchema,
      }),
    // The root board carries the workspace name, so the boards are stale too.
    onSuccess: () => queryClient.invalidateQueries(),
  });
};

const LAST_WORKSPACE_KEY = 'moodynote.workspace';

export const rememberWorkspace = (workspaceId: WorkspaceId): void => {
  try {
    localStorage.setItem(LAST_WORKSPACE_KEY, workspaceId);
  } catch {
    // Private browsing and disabled storage throw.
  }
};

export const forgetWorkspace = (workspaceId: WorkspaceId): void => {
  try {
    if (localStorage.getItem(LAST_WORKSPACE_KEY) === workspaceId) {
      localStorage.removeItem(LAST_WORKSPACE_KEY);
    }
  } catch {
    // Storage is unavailable.
  }
};

export const findActiveWorkspace = (
  workspaces: WorkspaceWithAccess[] | undefined,
  currentWorkspaceId: WorkspaceId | undefined,
): WorkspaceWithAccess | undefined => {
  if (workspaces === undefined) return undefined;
  const currentWorkspace = workspaces.find((workspace) => workspace.id === currentWorkspaceId);
  if (currentWorkspace !== undefined || currentWorkspaceId !== undefined) return currentWorkspace;
  return findPreferredWorkspace(workspaces) ?? undefined;
};

export const findPreferredWorkspace = (
  workspaces: WorkspaceWithAccess[],
): WorkspaceWithAccess | null => {
  let rememberedWorkspaceId: string | null = null;
  try {
    rememberedWorkspaceId = localStorage.getItem(LAST_WORKSPACE_KEY);
  } catch {
    rememberedWorkspaceId = null;
  }

  return (
    workspaces.find((workspace) => workspace.id === rememberedWorkspaceId) ?? workspaces[0] ?? null
  );
};
