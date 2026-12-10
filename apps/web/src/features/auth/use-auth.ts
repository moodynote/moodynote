import {
  accountExportTicketSchema,
  authCapabilitiesSchema,
  currentUserSchema,
  invitePreviewSchema,
  sessionResponseSchema,
  type AccountDeletion,
  type AuthCapabilities,
  type BootstrapRequest,
  type InviteAccept,
  type LoginRequest,
  type PasswordChange,
  type ProfileUpdate,
  type RegisterRequest,
  type SessionResponse,
  type Welcome,
} from '@moodynote/shared-types';
import {
  useMutation,
  useQuery,
  useQueryClient,
  type UseMutationResult,
} from '@tanstack/react-query';
import { z } from 'zod';
import { apiRequest, apiUploadBytes } from '../../lib/api-client';
import { useSession } from './session-store';

export const useAuthCapabilities = () =>
  useQuery({
    queryKey: ['auth', 'capabilities'],
    queryFn: ({ signal }) =>
      apiRequest('/auth/capabilities', { schema: authCapabilitiesSchema, signal }),
    staleTime: 60_000,
  });

const useSessionMutation = <TInput>(
  path: '/auth/login' | '/auth/bootstrap' | '/auth/register',
): UseMutationResult<SessionResponse, Error, TInput> => {
  const signedIn = useSession((state) => state.signedIn);
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: TInput) =>
      apiRequest(path, { method: 'POST', body: input, schema: sessionResponseSchema }),
    onSuccess: async (session) => {
      signedIn(session.accessToken, session.user);
      await queryClient.invalidateQueries();
    },
  });
};

export const useSignIn = () => useSessionMutation<LoginRequest>('/auth/login');
export const useBootstrap = () => useSessionMutation<BootstrapRequest>('/auth/bootstrap');
export const useRegister = () => useSessionMutation<RegisterRequest>('/auth/register');

export const useInvitePreview = (token: string) =>
  useQuery({
    queryKey: ['auth', 'invite', token],
    queryFn: ({ signal }) =>
      apiRequest(`/auth/invites/${token}`, { schema: invitePreviewSchema, signal }),
    retry: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

export const useAcceptInvite = (token: string) => {
  const signedIn = useSession((state) => state.signedIn);
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: InviteAccept) =>
      apiRequest(`/auth/invites/${token}/accept`, {
        method: 'POST',
        body: input,
        schema: sessionResponseSchema,
      }),
    onSuccess: async (session) => {
      // Before signedIn, or the app would open on the invite link.
      window.history.replaceState(null, '', '/');
      signedIn(session.accessToken, session.user);
      await queryClient.invalidateQueries();
    },
  });
};

export const useSignOut = () => {
  const signedOut = useSession((state) => state.signedOut);
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: () =>
      apiRequest('/auth/logout', { method: 'POST', schema: z.unknown(), skipRefresh: true }),
    onSettled: () => {
      signedOut();
      queryClient.clear();
    },
  });
};

export const useUpdateProfile = () => {
  const profileUpdated = useSession((state) => state.profileUpdated);

  return useMutation({
    mutationFn: (patch: ProfileUpdate) =>
      apiRequest('/auth/me', { method: 'PATCH', body: patch, schema: currentUserSchema }),
    onSuccess: profileUpdated,
  });
};

export const useWelcome = () => {
  const profileUpdated = useSession((state) => state.profileUpdated);
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: Welcome) =>
      apiRequest('/auth/me/welcome', { method: 'POST', body: input, schema: currentUserSchema }),
    onSuccess: (user) => {
      profileUpdated(user);
      void queryClient.invalidateQueries({ queryKey: ['admin', 'instance'] });
    },
  });
};

export const useMarkPracticed = () => {
  const profileUpdated = useSession((state) => state.profileUpdated);

  return useMutation({
    mutationFn: () =>
      apiRequest('/auth/me/practiced', { method: 'POST', schema: currentUserSchema }),
    onSuccess: profileUpdated,
  });
};

export const useUploadAvatar = () => {
  const profileUpdated = useSession((state) => state.profileUpdated);

  return useMutation({
    mutationFn: (bytes: Uint8Array) => apiUploadBytes('/auth/me/avatar', bytes, currentUserSchema),
    onSuccess: profileUpdated,
  });
};

export const useRemoveAvatar = () => {
  const profileUpdated = useSession((state) => state.profileUpdated);

  return useMutation({
    mutationFn: () =>
      apiRequest('/auth/me/avatar', { method: 'DELETE', schema: currentUserSchema }),
    onSuccess: profileUpdated,
  });
};

export const useChangePassword = () =>
  useMutation({
    mutationFn: (input: PasswordChange) =>
      apiRequest('/auth/me/password', { method: 'POST', body: input, schema: z.unknown() }),
  });

export const useDeleteAccount = () => {
  const signedOut = useSession((state) => state.signedOut);
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: AccountDeletion) =>
      apiRequest('/auth/me', { method: 'DELETE', body: input, schema: z.unknown() }),
    onSuccess: () => {
      signedOut();
      queryClient.clear();
    },
  });
};

export const useExportTicket = () =>
  useMutation({
    mutationFn: () =>
      apiRequest('/auth/me/export', { method: 'POST', schema: accountExportTicketSchema }),
  });

export type { AuthCapabilities };
