import {
  userGroupMemberSchema,
  userGroupSchema,
  type UserGroupCreate,
  type UserGroupId,
  type UserGroupUpdate,
  type UserId,
} from '@moodynote/shared-types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { apiRequest } from '../../lib/api-client';

const groupListSchema = z.array(userGroupSchema);
const memberListSchema = z.array(userGroupMemberSchema);

export const useGroups = () =>
  useQuery({
    queryKey: ['admin', 'groups'],
    queryFn: ({ signal }) => apiRequest('/groups', { schema: groupListSchema, signal }),
  });

export const useGroupMembers = (groupId: UserGroupId | null) =>
  useQuery({
    queryKey: ['admin', 'groups', groupId, 'members'],
    enabled: groupId !== null,
    queryFn: ({ signal }) =>
      apiRequest(`/groups/${groupId ?? ''}/members`, { schema: memberListSchema, signal }),
  });

// A group grants its members every workspace it reaches, so workspace queries go stale too.
const useGroupMutation = <TInput>(
  request: (input: TInput) => Promise<unknown>,
): ReturnType<typeof useMutation<unknown, Error, TInput>> => {
  const queryClient = useQueryClient();

  return useMutation<unknown, Error, TInput>({
    mutationFn: request,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['admin', 'groups'] });
      await queryClient.invalidateQueries({ queryKey: ['workspace'] });
      await queryClient.invalidateQueries({ queryKey: ['workspaces'] });
    },
  });
};

export const useCreateGroup = () =>
  useGroupMutation((input: UserGroupCreate) =>
    apiRequest('/groups', { method: 'POST', body: input, schema: userGroupSchema }),
  );

export const useUpdateGroup = () =>
  useGroupMutation(({ groupId, patch }: { groupId: UserGroupId; patch: UserGroupUpdate }) =>
    apiRequest(`/groups/${groupId}`, { method: 'PATCH', body: patch, schema: userGroupSchema }),
  );

export const useDeleteGroup = () =>
  useGroupMutation((groupId: UserGroupId) =>
    apiRequest(`/groups/${groupId}`, { method: 'DELETE', schema: z.unknown() }),
  );

export const useAddGroupMember = () =>
  useGroupMutation(({ groupId, email }: { groupId: UserGroupId; email: string }) =>
    apiRequest(`/groups/${groupId}/members`, {
      method: 'POST',
      body: { email },
      schema: memberListSchema,
    }),
  );

export const useRemoveGroupMember = () =>
  useGroupMutation(({ groupId, userId }: { groupId: UserGroupId; userId: UserId }) =>
    apiRequest(`/groups/${groupId}/members/${userId}`, { method: 'DELETE', schema: z.unknown() }),
  );
