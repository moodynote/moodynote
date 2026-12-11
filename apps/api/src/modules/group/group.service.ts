import type {
  UserGroup,
  UserGroupCreate,
  UserGroupId,
  UserGroupMember,
  UserGroupUpdate,
  UserId,
} from '@moodynote/shared-types';
import { Injectable } from '@nestjs/common';
import { GroupNotFoundError, UserNotFoundError } from '../../common/errors/app-error';
import { PermissionService } from '../permission/permission.service';
import { UserRepository, avatarAddress } from '../user/user.repository';
import { GroupRepository } from './group.repository';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class GroupService {
  constructor(
    private readonly groups: GroupRepository,
    private readonly users: UserRepository,
    private readonly permissions: PermissionService,
    private readonly audit: AuditService,
  ) {}

  async create(input: UserGroupCreate, createdBy: UserId): Promise<UserGroup> {
    const row = await this.groups.create(input.name, input.description, createdBy);
    await this.audit.record('group.created', {
      targetType: 'group',
      targetId: row.id,
      metadata: { name: row.name },
    });
    return {
      id: row.id as UserGroupId,
      name: row.name,
      description: row.description,
      memberCount: 0,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async list(): Promise<UserGroup[]> {
    const rows = await this.groups.list();
    return rows.map((row) => ({
      id: row.id as UserGroupId,
      name: row.name,
      description: row.description,
      memberCount: row.memberCount,
      createdAt: row.createdAt.toISOString(),
    }));
  }

  async update(groupId: UserGroupId, patch: UserGroupUpdate): Promise<UserGroup> {
    const row = await this.groups.update(groupId, patch);
    if (!row) throw new GroupNotFoundError(groupId);
    await this.audit.record('group.updated', {
      targetType: 'group',
      targetId: groupId,
      metadata: { name: row.name },
    });

    const [withCount] = (await this.groups.list()).filter((group) => group.id === groupId);
    return {
      id: row.id as UserGroupId,
      name: row.name,
      description: row.description,
      memberCount: withCount?.memberCount ?? 0,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async remove(groupId: UserGroupId): Promise<void> {
    // Read while the memberships still exist, and invalidated once they are gone: a request in
    // between would cache the role the group still gave.
    const memberIds = await this.permissions.groupMemberIds(groupId);
    const name = await this.groups.remove(groupId);
    if (name === null) throw new GroupNotFoundError(groupId);
    await this.permissions.invalidateUsers(memberIds);
    await this.audit.record('group.deleted', {
      targetType: 'group',
      targetId: groupId,
      metadata: { name },
    });
  }

  async listMembers(groupId: UserGroupId): Promise<UserGroupMember[]> {
    await this.assertExists(groupId);
    const rows = await this.groups.listMembers(groupId);
    return rows.map((row) => ({
      userId: row.userId as UserId,
      displayName: row.displayName,
      email: row.email,
      avatarUrl: avatarAddress(row.userId, row.avatarVersion),
      addedAt: row.addedAt.toISOString(),
    }));
  }

  async addMember(groupId: UserGroupId, email: string): Promise<UserGroupMember[]> {
    await this.assertExists(groupId);

    const user = await this.users.findByEmail(email);
    if (!user) throw new UserNotFoundError();

    await this.groups.addMember(groupId, user.id as UserId);
    await this.permissions.invalidateUser(user.id as UserId);
    await this.audit.record('group.member_added', {
      targetType: 'group',
      targetId: groupId,
      metadata: { userId: user.id },
    });

    return this.listMembers(groupId);
  }

  async removeMember(groupId: UserGroupId, userId: UserId): Promise<void> {
    await this.assertExists(groupId);

    if (!(await this.groups.removeMember(groupId, userId))) {
      throw new UserNotFoundError(userId);
    }
    await this.permissions.invalidateUser(userId);
    await this.audit.record('group.member_removed', {
      targetType: 'group',
      targetId: groupId,
      metadata: { userId },
    });
  }

  private async assertExists(groupId: UserGroupId): Promise<void> {
    if (!(await this.groups.findById(groupId))) throw new GroupNotFoundError(groupId);
  }
}
