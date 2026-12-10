import {
  webhookCreatedSchema,
  webhookSchema,
  webhookTestSchema,
  type WebhookCreate,
  type WebhookUpdate,
  type WorkspaceId,
} from '@moodynote/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { apiRequest } from '../../lib/api-client';

const webhooksQueryKey = (workspaceId: WorkspaceId | undefined) => [
  'workspace',
  workspaceId,
  'webhooks',
];
const webhooksPath = (workspaceId: WorkspaceId | undefined) =>
  `/workspaces/${workspaceId ?? ''}/webhooks`;

export const useWebhooks = (workspaceId: WorkspaceId | undefined) =>
  useQuery({
    queryKey: webhooksQueryKey(workspaceId),
    enabled: workspaceId !== undefined,
    queryFn: ({ signal }) =>
      apiRequest(webhooksPath(workspaceId), { schema: z.array(webhookSchema), signal }),
  });

export const useCreateWebhook = (workspaceId: WorkspaceId | undefined) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: WebhookCreate) =>
      apiRequest(webhooksPath(workspaceId), {
        method: 'POST',
        body: input,
        schema: webhookCreatedSchema,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: webhooksQueryKey(workspaceId) }),
  });
};

export const useUpdateWebhook = (workspaceId: WorkspaceId | undefined) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, change }: { id: string; change: WebhookUpdate }) =>
      apiRequest(`${webhooksPath(workspaceId)}/${id}`, {
        method: 'PATCH',
        body: change,
        schema: webhookSchema,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: webhooksQueryKey(workspaceId) }),
  });
};

export const useRemoveWebhook = (workspaceId: WorkspaceId | undefined) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiRequest(`${webhooksPath(workspaceId)}/${id}`, {
        method: 'DELETE',
        schema: z.unknown(),
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: webhooksQueryKey(workspaceId) }),
  });
};

export const useTestWebhook = (workspaceId: WorkspaceId | undefined) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiRequest(`${webhooksPath(workspaceId)}/${id}/test`, {
        method: 'POST',
        schema: webhookTestSchema,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: webhooksQueryKey(workspaceId) }),
  });
};
