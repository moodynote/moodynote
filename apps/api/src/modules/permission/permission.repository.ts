import type {
  AssetId,
  BoardId,
  UserGroupId,
  UserId,
  WorkspaceId,
  WorkspaceRole,
} from '@moodynote/shared-types';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { unionAll } from 'drizzle-orm/pg-core';
import { DATABASE, type Database } from '../../database/database.module';
import {
  assets,
  boards,
  userGroupMembers,
  userGroups,
  workspaceGroupAccess,
  workspaceMembers,
  workspaces,
} from '../../database/schema';

export type AccessSourceRow = {
  role: WorkspaceRole;
  groupId: string | null;
  groupName: string | null;
};

@Injectable()
export class PermissionRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  // Group access is computed, never copied into workspace_members, so leaving a group revokes it.
  async findAccessSources(userId: UserId, workspaceId: WorkspaceId): Promise<AccessSourceRow[]> {
    const direct = this.db
      .select({
        role: workspaceMembers.role,
        groupId: sql<string | null>`null::uuid`,
        groupName: sql<string | null>`null::text`,
      })
      .from(workspaceMembers)
      .where(
        and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)),
      );

    const viaGroups = this.db
      .select({
        role: workspaceGroupAccess.role,
        groupId: sql<string | null>`${userGroups.id}`,
        groupName: sql<string | null>`${userGroups.name}`,
      })
      .from(workspaceGroupAccess)
      .innerJoin(userGroupMembers, eq(userGroupMembers.groupId, workspaceGroupAccess.groupId))
      .innerJoin(userGroups, eq(userGroups.id, workspaceGroupAccess.groupId))
      .where(
        and(eq(workspaceGroupAccess.workspaceId, workspaceId), eq(userGroupMembers.userId, userId)),
      );

    return unionAll(direct, viaGroups);
  }

  async findWorkspaceIdOfBoard(boardId: BoardId): Promise<WorkspaceId | null> {
    const [row] = await this.db
      .select({ workspaceId: boards.workspaceId })
      .from(boards)
      .innerJoin(workspaces, eq(workspaces.id, boards.workspaceId))
      .where(and(eq(boards.id, boardId), isNull(boards.deletedAt), isNull(workspaces.deletedAt)))
      .limit(1);

    return (row?.workspaceId as WorkspaceId | undefined) ?? null;
  }

  async findWorkspaceIdOfAsset(assetId: AssetId): Promise<WorkspaceId | null> {
    const [row] = await this.db
      .select({ workspaceId: assets.workspaceId })
      .from(assets)
      .where(eq(assets.id, assetId))
      .limit(1);

    return (row?.workspaceId as WorkspaceId | undefined) ?? null;
  }

  async findGroupMemberIds(groupId: UserGroupId): Promise<UserId[]> {
    const rows = await this.db
      .select({ userId: userGroupMembers.userId })
      .from(userGroupMembers)
      .where(eq(userGroupMembers.groupId, groupId));

    return rows.map((row) => row.userId as UserId);
  }
}
