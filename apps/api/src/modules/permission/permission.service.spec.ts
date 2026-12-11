import type { UserGroupId, UserId } from '@moodynote/shared-types';
import { PermissionService } from './permission.service';

const ANNA = '22222222-2222-4222-8222-222222222222' as UserId;
const BRUNO = '33333333-3333-4333-8333-333333333333' as UserId;
const GROUP = '44444444-4444-4444-8444-444444444444' as UserGroupId;

describe('PermissionService, on a change of access', () => {
  const setUp = (members: UserId[] = []) => {
    const order: string[] = [];
    const pipeline: { incr: jest.Mock; exec: jest.Mock } = {
      incr: jest.fn((): unknown => pipeline),
      exec: jest.fn(() => {
        order.push('cache');
        return Promise.resolve([]);
      }),
    };
    const redis = {
      incr: jest.fn(() => {
        order.push('cache');
        return Promise.resolve(1);
      }),
      multi: () => pipeline,
    };
    const realtime = {
      accessChanged: jest.fn((ids: UserId[]) => {
        order.push(`told:${ids.join(',')}`);
        return Promise.resolve();
      }),
    };
    const repository = { findGroupMemberIds: jest.fn().mockResolvedValue(members) };
    const service = new PermissionService(repository as never, redis as never, realtime as never);
    return { service, realtime, order };
  };

  it('tells the open boards of the person, once the cache has moved on', async () => {
    const { service, order } = setUp();

    await service.invalidateUser(ANNA);

    expect(order).toEqual(['cache', `told:${ANNA}`]);
  });

  it('tells nobody about a workspace that has only just been made', async () => {
    const { service, realtime, order } = setUp();

    await service.invalidateUser(ANNA, { tellOpenBoards: false });

    expect(order).toEqual(['cache']);
    expect(realtime.accessChanged).not.toHaveBeenCalled();
  });

  it('tells every member of a group in one go', async () => {
    const { service, order } = setUp([ANNA, BRUNO]);

    await service.invalidateGroup(GROUP);

    expect(order).toEqual(['cache', `told:${ANNA},${BRUNO}`]);
  });

  it('tells the people it is given, with no group left to read them from', async () => {
    const { service, order } = setUp();

    await service.invalidateUsers([ANNA, BRUNO]);

    expect(order).toEqual(['cache', `told:${ANNA},${BRUNO}`]);
  });

  it('has nobody to tell about an empty group', async () => {
    const { service, realtime } = setUp([]);

    await service.invalidateGroup(GROUP);

    expect(realtime.accessChanged).not.toHaveBeenCalled();
  });
});
