import { apiKeyCreatedSchema, apiKeySchema, type ApiKeyCreate } from '@moodynote/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { apiRequest } from '../../lib/api-client';

const API_KEYS_QUERY_KEY = ['api-keys'];

export const useApiKeys = () =>
  useQuery({
    queryKey: API_KEYS_QUERY_KEY,
    queryFn: ({ signal }) =>
      apiRequest('/auth/me/api-keys', { schema: z.array(apiKeySchema), signal }),
  });

export const useCreateApiKey = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ApiKeyCreate) =>
      apiRequest('/auth/me/api-keys', {
        method: 'POST',
        body: input,
        schema: apiKeyCreatedSchema,
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: API_KEYS_QUERY_KEY }),
  });
};

export const useRevokeApiKey = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiRequest(`/auth/me/api-keys/${id}`, { method: 'DELETE', schema: z.unknown() }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: API_KEYS_QUERY_KEY }),
  });
};
