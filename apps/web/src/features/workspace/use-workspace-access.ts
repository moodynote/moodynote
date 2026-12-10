import {
  memberCandidateSchema,
  workspaceAccessEntrySchema,
  workspaceGroupAccessSchema,
  type UserGroupId,
  type UserId,
  type WorkspaceId,
  type WorkspaceRole,
} from '@moodynote/shared-types';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { apiRequest } from '../../lib/api-client';

const accessListSchema = z.array(workspaceAccessEntrySchema);
const groupAccessListSchema = z.array(workspaceGroupAccessSchema);
const candidateListSchema = z.array(memberCandidateSchema);

export const useWorkspaceAccess = (workspaceId: WorkspaceId | undefined) =>
  useQuery({
    queryKey: ['workspace', workspaceId, 'access'],
    enabled: workspaceId !== undefined,
    queryFn: ({ signal }) =>
      apiRequest(`/workspaces/${workspaceId ?? ''}/members`, { schema: accessListSchema, signal }),
  });

export const useWorkspaceGroupAccess = (workspaceId: WorkspaceId | undefined) =>
  useQuery({
    queryKey: ['workspace', workspaceId, 'groups'],
    enabled: workspaceId !== undefined,
    queryFn: ({ signal }) =>
      apiRequest(`/workspaces/${workspaceId ?? ''}/groups`, {
        schema: groupAccessListSchema,
        signal,
      }),
  });

export const useMemberCandidates = (workspaceId: WorkspaceId | undefined, query: string) =>
  useQuery({
    queryKey: ['workspace', workspaceId, 'candidates', query],
    enabled: workspaceId !== undefined && query.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    queryFn: ({ signal }) =>
      apiRequest(
        `/workspaces/${workspaceId ?? ''}/member-candidates?q=${encodeURIComponent(query)}`,
        { schema: candidateListSchema, signal },
      ),
  });

// Invalidates the whole workspace: a group grant also changes the members and the caller's role.
const useAccessMutation = <TInput>(
  workspaceId: WorkspaceId | undefined,
  request: (input: TInput) => Promise<unknown>,
): ReturnType<typeof useMutation<unknown, Error, TInput>> => {
  const queryClient = useQueryClient();

  return useMutation<unknown, Error, TInput>({
    mutationFn: request,
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['workspace', workspaceId] });
      await queryClient.invalidateQueries({ queryKey: ['workspaces'] });
    },
  });
};

export const useAddMember = (workspaceId: WorkspaceId | undefined) =>
  useAccessMutation(workspaceId, (input: { email: string; role: WorkspaceRole }) =>
    apiRequest(`/workspaces/${workspaceId ?? ''}/members`, {
      method: 'POST',
      body: input,
      schema: accessListSchema,
    }),
  );

export const useChangeMemberRole = (workspaceId: WorkspaceId | undefined) =>
  useAccessMutation(workspaceId, ({ userId, role }: { userId: UserId; role: WorkspaceRole }) =>
    apiRequest(`/workspaces/${workspaceId ?? ''}/members/${userId}`, {
      method: 'PATCH',
      body: { role },
      schema: z.unknown(),
    }),
  );

export const useRemoveMember = (workspaceId: WorkspaceId | undefined) =>
  useAccessMutation(workspaceId, (userId: UserId) =>
    apiRequest(`/workspaces/${workspaceId ?? ''}/members/${userId}`, {
      method: 'DELETE',
      schema: z.unknown(),
    }),
  );

export const useGrantGroupAccess = (workspaceId: WorkspaceId | undefined) =>
  useAccessMutation(workspaceId, (input: { groupId: UserGroupId; role: WorkspaceRole }) =>
    apiRequest(`/workspaces/${workspaceId ?? ''}/groups`, {
      method: 'PUT',
      body: input,
      schema: z.unknown(),
    }),
  );

export const useRevokeGroupAccess = (workspaceId: WorkspaceId | undefined) =>
  useAccessMutation(workspaceId, (groupId: UserGroupId) =>
    apiRequest(`/workspaces/${workspaceId ?? ''}/groups/${groupId}`, {
      method: 'DELETE',
      schema: z.unknown(),
    }),
  );
