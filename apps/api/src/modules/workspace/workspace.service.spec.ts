import type { UserId, WorkspaceId } from '@moodynote/shared-types';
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
