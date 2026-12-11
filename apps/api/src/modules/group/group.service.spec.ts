import type { UserGroupId, UserId } from '@moodynote/shared-types';
import { GroupNotFoundError } from '../../common/errors/app-error';
import { GroupService } from './group.service';

const GROUP = 'g-1' as UserGroupId;
const MEMBERS = ['u-1', 'u-2'] as UserId[];

describe('GroupService.remove', () => {
  const setUp = (removedName: string | null) => {
    const order: string[] = [];
    const service = new GroupService(
      {
        remove: () => {
          order.push('remove');
          return Promise.resolve(removedName);
        },
      } as never,
      undefined as never,
      {
        groupMemberIds: () => {
          order.push('read');
          return Promise.resolve(MEMBERS);
        },
        invalidateUsers: (userIds: UserId[]) => {
          order.push(`invalidate:${userIds.join(',')}`);
          return Promise.resolve();
        },
      } as never,
      { record: () => Promise.resolve() } as never,
    );
    return { service, order };
  };

  it('reads the members before the group goes and forgets their roles after', async () => {
    const { service, order } = setUp('Designers');

    await service.remove(GROUP);

    expect(order).toEqual(['read', 'remove', 'invalidate:u-1,u-2']);
  });

  it('forgets nothing about a group that was not there', async () => {
    const { service, order } = setUp(null);

    await expect(service.remove(GROUP)).rejects.toBeInstanceOf(GroupNotFoundError);
    expect(order).toEqual(['read', 'remove']);
  });
});
