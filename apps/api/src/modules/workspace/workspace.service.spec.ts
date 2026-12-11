import type { UserGroupId, UserId, WorkspaceId } from '@moodynote/shared-types';
import { WorkspaceLastOwnerError } from '../../common/errors/app-error';
import type { MemberCandidateRow } from './workspace.repository';
import { WorkspaceService } from './workspace.service';

const repositoryAnswering = (rows: MemberCandidateRow[], calls: unknown[][]) =>
  ({
    listMemberCandidates: (...args: unknown[]) => {
      calls.push(args);
      return Promise.resolve(rows);
    },
  }) as never;

describe('WorkspaceService.listMemberCandidates', () => {
  it('maps rows to candidates and asks for no more than the cap', async () => {
    const calls: unknown[][] = [];
    const service = new WorkspaceService(
      repositoryAnswering(
        [
          { userId: 'u-1', displayName: 'Ada', email: 'ada@example.test', avatarVersion: 'v-9' },
          { userId: 'u-2', displayName: 'Bo', email: 'bo@example.test', avatarVersion: null },
        ],
        calls,
      ),
      undefined as never,
      undefined as never,
      undefined as never,
      undefined as never,
      undefined as never,
      { record: () => Promise.resolve() } as never,
      undefined as never,
    );

    const candidates = await service.listMemberCandidates('ws-1' as WorkspaceId, 'a');

    expect(candidates).toEqual([
      {
        userId: 'u-1' as UserId,
        displayName: 'Ada',
        email: 'ada@example.test',
        avatarUrl: '/api/assets/avatars/u-1?v=v-9',
      },
      { userId: 'u-2' as UserId, displayName: 'Bo', email: 'bo@example.test', avatarUrl: null },
    ]);
    expect(calls).toEqual([['ws-1', 'a', 8]]);
  });
});

describe('WorkspaceService telling the open screens', () => {
  const row = {
    id: 'ws-1',
    name: 'Renamed',
    rootBoardId: 'b-root',
    createdAt: new Date(0),
    updatedAt: new Date(0),
  };
  const serviceTelling = (told: unknown[][], order: string[]) =>
    new WorkspaceService(
      {
        rename: () => Promise.resolve(row),
        findById: () => Promise.resolve(row),
        boardIdsOf: () => {
          order.push('read');
          return Promise.resolve(['b-root', 'b-child']);
        },
        softDelete: () => {
          order.push('delete');
          return Promise.resolve();
        },
      } as never,
      undefined as never,
      undefined as never,
      undefined as never,
      {
        boardsChanged: (...args: unknown[]) => {
          order.push('tell');
          told.push(args);
          return Promise.resolve();
        },
      } as never,
      undefined as never,
      { record: () => Promise.resolve() } as never,
      undefined as never,
    );

  it('names every board of a renamed workspace', async () => {
    const told: unknown[][] = [];
    await serviceTelling(told, []).rename('ws-1' as WorkspaceId, 'Renamed');

    expect(told).toEqual([['ws-1', ['b-root', 'b-child']]]);
  });

  it('names the boards of a deleted workspace, read before they go', async () => {
    const told: unknown[][] = [];
    const order: string[] = [];
    await serviceTelling(told, order).remove('ws-1' as WorkspaceId);

    expect(order).toEqual(['read', 'delete', 'tell']);
    expect(told).toEqual([['ws-1', ['b-root', 'b-child']]]);
  });
});

describe('WorkspaceService.revokeGroupAccess', () => {
  it('forgets the cached roles once the access is gone', async () => {
    const order: string[] = [];
    const service = new WorkspaceService(
      {
        removeGroupAccess: () => {
          order.push('remove');
          return Promise.resolve();
        },
      } as never,
      undefined as never,
      undefined as never,
      {
        invalidateGroup: () => {
          order.push('invalidate');
          return Promise.resolve();
        },
      } as never,
      undefined as never,
      undefined as never,
      { record: () => Promise.resolve() } as never,
      undefined as never,
    );

    await service.revokeGroupAccess('ws-1' as WorkspaceId, 'g-1' as UserGroupId);

    expect(order).toEqual(['remove', 'invalidate']);
  });
});

describe('WorkspaceService.addMember, for someone already a member', () => {
  const serviceWithOwners = (directOwners: number, upserts: unknown[][]) =>
    new WorkspaceService(
      {
        findMemberRole: () => Promise.resolve('owner'),
        countDirectOwners: () => Promise.resolve(directOwners),
        upsertMember: (...args: unknown[]) => {
          upserts.push(args);
          return Promise.resolve();
        },
        findById: () => Promise.resolve(null),
        listAccess: () => Promise.resolve([]),
      } as never,
      { findByEmail: () => Promise.resolve({ id: 'u-1' }) } as never,
      undefined as never,
      { invalidateUser: () => Promise.resolve() } as never,
      undefined as never,
      undefined as never,
      { record: () => Promise.resolve() } as never,
      undefined as never,
    );
  const addAsEditor = (service: WorkspaceService) =>
    service.addMember('ws-1' as WorkspaceId, 'ada@example.test', 'editor', 'u-9' as UserId);

  it('refuses to lower the only owner', async () => {
    const upserts: unknown[][] = [];

    await expect(addAsEditor(serviceWithOwners(1, upserts))).rejects.toBeInstanceOf(
      WorkspaceLastOwnerError,
    );
    expect(upserts).toEqual([]);
  });

  it('lowers an owner who is not the only one', async () => {
    const upserts: unknown[][] = [];

    await addAsEditor(serviceWithOwners(2, upserts));

    expect(upserts).toEqual([['ws-1', 'u-1', 'editor']]);
  });
});
