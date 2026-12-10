import {
  adminUserSchema,
  instanceSettingsSchema,
  oidcCheckSchema,
  oidcSettingsResponseSchema,
  smtpSettingsResponseSchema,
  smtpSettingsSchema,
  smtpTestResultSchema,
  userListSchema,
  type AdminUserCreate,
  type AdminUserUpdate,
  type InstanceSettingsUpdate,
  type OidcSettingsUpdate,
  type SetupAccess,
  type SetupEmail,
  type SmtpSettingsUpdate,
  type UserId,
} from '@moodynote/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { ApiRequestError, apiRequest } from '../../lib/api-client';

export const useAdminUsers = (search: string) =>
  useQuery({
    queryKey: ['admin', 'users', search],
    queryFn: ({ signal }) =>
      apiRequest(`/users?search=${encodeURIComponent(search)}`, {
        schema: userListSchema,
        signal,
      }),
    placeholderData: (previousResult) => previousResult,
  });

const useUserMutation = <TInput>(
  request: (input: TInput) => Promise<unknown>,
): ReturnType<typeof useMutation<unknown, Error, TInput>> => {
  const queryClient = useQueryClient();

  return useMutation<unknown, Error, TInput>({
    mutationFn: request,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['admin', 'users'] }),
  });
};

export const useCreateUser = () =>
  useUserMutation((input: AdminUserCreate) =>
    apiRequest('/users', { method: 'POST', body: input, schema: adminUserSchema }),
  );

export const useUpdateUser = () =>
  useUserMutation(({ userId, patch }: { userId: UserId; patch: AdminUserUpdate }) =>
    apiRequest(`/users/${userId}`, { method: 'PATCH', body: patch, schema: adminUserSchema }),
  );

export const useResetUserPassword = () =>
  useUserMutation(({ userId, password }: { userId: UserId; password: string }) =>
    apiRequest(`/users/${userId}/password`, {
      method: 'POST',
      body: { password },
      schema: z.unknown(),
    }),
  );

export const useDeleteUser = () =>
  useUserMutation(({ userId, anonymiseNow }: { userId: UserId; anonymiseNow: boolean }) =>
    apiRequest(`/users/${userId}${anonymiseNow ? '?now=true' : ''}`, {
      method: 'DELETE',
      schema: z.unknown(),
    }),
  );

export const useInstanceSettings = ({ enabled = true }: { enabled?: boolean } = {}) =>
  useQuery({
    queryKey: ['admin', 'instance'],
    queryFn: ({ signal }) =>
      apiRequest('/instance/settings', { schema: instanceSettingsSchema, signal }),
    enabled,
  });

export const useUpdateInstanceSettings = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (patch: InstanceSettingsUpdate) =>
      apiRequest('/instance/settings', {
        method: 'PATCH',
        body: patch,
        schema: instanceSettingsSchema,
      }),
    // The instance name is also cached by the /auth/capabilities query.
    onSuccess: () => queryClient.invalidateQueries(),
  });
};

export const useSmtpSettings = () =>
  useQuery({
    queryKey: ['admin', 'smtp'],
    queryFn: async ({ signal }) =>
      (await apiRequest('/instance/smtp', { schema: smtpSettingsResponseSchema, signal })).settings,
  });

export const useSaveSmtp = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (update: SmtpSettingsUpdate | null) =>
      update === null
        ? apiRequest('/instance/smtp', { method: 'DELETE', schema: z.unknown() })
        : apiRequest('/instance/smtp', { method: 'PUT', body: update, schema: smtpSettingsSchema }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'smtp'] });
      void queryClient.invalidateQueries({ queryKey: ['notifications', 'preferences'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'instance'] });
    },
  });
};

export const useTestSmtp = () =>
  useMutation({
    mutationFn: () =>
      apiRequest('/instance/smtp/test', { method: 'POST', schema: smtpTestResultSchema }),
  });

export const useOidcSettings = () =>
  useQuery({
    queryKey: ['admin', 'oidc'],
    queryFn: ({ signal }) =>
      apiRequest('/instance/oidc', { schema: oidcSettingsResponseSchema, signal }),
  });

export const useSaveOidc = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (update: OidcSettingsUpdate | null) =>
      update === null
        ? apiRequest('/instance/oidc', { method: 'DELETE', schema: z.unknown() })
        : apiRequest('/instance/oidc', {
            method: 'PUT',
            body: update,
            schema: oidcSettingsResponseSchema,
          }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'oidc'] });
      void queryClient.invalidateQueries({ queryKey: ['auth', 'capabilities'] });
    },
  });
};

const useSetupAnswer = <TAnswer>(step: 'access' | 'email') => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (answer: TAnswer) =>
      apiRequest(`/instance/setup/${step}`, {
        method: 'POST',
        body: answer,
        schema: instanceSettingsSchema,
      }),
    onSuccess: (settings) => {
      queryClient.setQueryData(['admin', 'instance'], settings);
      void queryClient.invalidateQueries({ queryKey: ['auth', 'capabilities'] });
    },
    onError: (error) => {
      if (error instanceof ApiRequestError && error.code === 'SETUP_STEP_MISMATCH') {
        void queryClient.invalidateQueries({ queryKey: ['admin', 'instance'] });
      }
    },
  });
};

export const useSetupAccess = () => useSetupAnswer<SetupAccess>('access');
export const useSetupEmail = () => useSetupAnswer<SetupEmail>('email');

export const useCheckOidc = () =>
  useMutation({
    mutationFn: (issuerUrl: string) =>
      apiRequest('/instance/oidc/check', {
        method: 'POST',
        body: { issuerUrl },
        schema: oidcCheckSchema,
      }),
  });
