import {
  hasWorkspaceRole,
  resolveEffectiveRole,
  type AssetId,
  type BoardId,
  type EffectiveAccess,
  type GlobalRole,
  type RoleSource,
  type UserGroupId,
  type UserId,
  type WorkspaceId,
  type WorkspaceRole,
} from '@moodynote/shared-types';
import { Inject, Injectable } from '@nestjs/common';
import type Redis from 'ioredis';
import { WorkspaceRoleInsufficientError } from '../../common/errors/app-error';
import { REDIS } from '../../redis/redis.module';
import { RealtimeNotifier } from '../realtime/realtime-notifier';
import { PermissionRepository } from './permission.repository';

const CACHE_TTL_SECONDS = 60;

const NO_ACCESS = 'none';

const versionKey = (userId: UserId) => `permver:${userId}`;
const accessKey = (userId: UserId, version: string, workspaceId: WorkspaceId) =>
  `perm:${userId}:${version}:${workspaceId}`;

@Injectable()
export class PermissionService {
  constructor(
    private readonly repository: PermissionRepository,
    @Inject(REDIS) private readonly redis: Redis,
    private readonly realtime: RealtimeNotifier,
  ) {}

  // The most permissive role across direct membership and every group wins.
  async resolve(
    userId: UserId,
    globalRole: GlobalRole,
    workspaceId: WorkspaceId,
  ): Promise<EffectiveAccess | null> {
    // A super admin holds the database and the volumes, so refusing one here would protect nothing.
    if (globalRole === 'super_admin') {
      return { role: 'owner', sources: [{ type: 'global_admin', role: 'owner' }] };
    }

    const version = await this.currentVersion(userId);
    const key = accessKey(userId, version, workspaceId);

    const cached = await this.redis.get(key);
    if (cached === NO_ACCESS) return null;
    if (cached !== null) return JSON.parse(cached) as EffectiveAccess;

    const access = await this.computeAccess(userId, workspaceId);
    await this.redis.set(
      key,
      access === null ? NO_ACCESS : JSON.stringify(access),
      'EX',
      CACHE_TTL_SECONDS,
    );

    return access;
  }

  async workspaceOfBoard(boardId: BoardId): Promise<WorkspaceId | null> {
    return this.repository.findWorkspaceIdOfBoard(boardId);
  }

  async workspaceOfAsset(assetId: AssetId): Promise<WorkspaceId | null> {
    return this.repository.findWorkspaceIdOfAsset(assetId);
  }

  async requireRole(
    userId: UserId,
    globalRole: GlobalRole,
    workspaceId: WorkspaceId,
    required: WorkspaceRole,
  ): Promise<EffectiveAccess> {
    const access = await this.resolve(userId, globalRole, workspaceId);

    if (access === null || !hasWorkspaceRole(access.role, required)) {
      throw new WorkspaceRoleInsufficientError(required, access?.role ?? null);
    }

    return access;
  }

  async invalidateUser(
    userId: UserId,
    { tellOpenBoards = true }: { tellOpenBoards?: boolean } = {},
  ): Promise<void> {
    // Open boards are told after the bump, or their new request would read the stale entry.
    await this.redis.incr(versionKey(userId));
    if (tellOpenBoards) await this.realtime.accessChanged([userId]);
  }

  async invalidateGroup(groupId: UserGroupId): Promise<void> {
    await this.invalidateUsers(await this.groupMemberIds(groupId));
  }

  groupMemberIds(groupId: UserGroupId): Promise<UserId[]> {
    return this.repository.findGroupMemberIds(groupId);
  }

  async invalidateUsers(userIds: UserId[]): Promise<void> {
    if (userIds.length === 0) return;

    const pipeline = this.redis.multi();
    for (const userId of userIds) {
      pipeline.incr(versionKey(userId));
    }
    await pipeline.exec();
    await this.realtime.accessChanged(userIds);
  }

  private async currentVersion(userId: UserId): Promise<string> {
    return (await this.redis.get(versionKey(userId))) ?? '0';
  }

  private async computeAccess(
    userId: UserId,
    workspaceId: WorkspaceId,
  ): Promise<EffectiveAccess | null> {
    const rows = await this.repository.findAccessSources(userId, workspaceId);
    if (rows.length === 0) return null;

    const sources: RoleSource[] = rows.map((row) =>
      row.groupId === null
        ? { type: 'direct', role: row.role }
        : { type: 'group', role: row.role, groupId: row.groupId, groupName: row.groupName ?? '' },
    );

    const role = resolveEffectiveRole(sources.map((source) => source.role));
    if (role === null) return null;

    return { role, sources };
  }
}
