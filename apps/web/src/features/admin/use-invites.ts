import {
  adminInviteSchema,
  inviteListSchema,
  inviteSentSchema,
  type AdminInviteCreate,
  type GlobalRole,
  type InviteId,
} from '@moodynote/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { apiRequest } from '../../lib/api-client';

const INVITES_QUERY_KEY = ['admin', 'invites'] as const;

export const useInvites = () =>
  useQuery({
    queryKey: INVITES_QUERY_KEY,
    queryFn: async ({ signal }) =>
      (await apiRequest('/invites', { schema: inviteListSchema, signal })).invites,
  });

const useInviteMutation = <TInput, TOutput>(request: (input: TInput) => Promise<TOutput>) => {
  const queryClient = useQueryClient();
  return useMutation<TOutput, Error, TInput>({
    mutationFn: request,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: INVITES_QUERY_KEY }),
  });
};

/** The response is the only place the invite link can be read. */
export const useSendInvite = () =>
  useInviteMutation((input: AdminInviteCreate) =>
    apiRequest('/invites', { method: 'POST', body: input, schema: inviteSentSchema }),
  );

export const useResendInvite = () =>
  useInviteMutation((inviteId: InviteId) =>
    apiRequest(`/invites/${inviteId}/resend`, { method: 'POST', schema: inviteSentSchema }),
  );

export const useSetInviteRole = () =>
  useInviteMutation(({ inviteId, globalRole }: { inviteId: InviteId; globalRole: GlobalRole }) =>
    apiRequest(`/invites/${inviteId}`, {
      method: 'PATCH',
      body: { globalRole },
      schema: adminInviteSchema,
    }),
  );

export const useRevokeInvite = () =>
  useInviteMutation((inviteId: InviteId) =>
    apiRequest(`/invites/${inviteId}`, { method: 'DELETE', schema: z.unknown() }),
  );
