import {
  newWorkspaceId,
  type BoardId,
  type OrganizationId,
  type UserGroupId,
  type UserId,
  type WorkspaceId,
  type WorkspaceRole,
} from '@moodynote/shared-types';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, exists, ilike, inArray, isNull, not, or, sql } from 'drizzle-orm';
import { DATABASE, type Database } from '../../database/database.module';
import {
  boardDocuments,
  boards,
  userGroupMembers,
  userGroups,
  users,
  workspaceGroupAccess,
  workspaceMembers,
  workspaces,
  type WorkspaceRow,
} from '../../database/schema';

export type WorkspaceWithRoot = WorkspaceRow & {
  rootBoardId: BoardId;
  rootIcon: string | null;
  rootIconColor: string | null;
};

const toWorkspaceWithRoot = (row: {
  workspace: WorkspaceRow;
  rootBoardId: string;
  rootIcon: string | null;
  rootIconColor: string | null;
}): WorkspaceWithRoot => ({
  ...row.workspace,
  rootBoardId: row.rootBoardId as BoardId,
  rootIcon: row.rootIcon,
  rootIconColor: row.rootIconColor,
});

export type WorkspaceAccessRow = {
  userId: string;
  displayName: string;
  email: string;
  avatarVersion: string | null;
  directRole: WorkspaceRole | null;
  groupId: string | null;
  groupName: string | null;
  groupRole: WorkspaceRole | null;
};

export type MemberCandidateRow = {
  userId: string;
  displayName: string;
  email: string;
  avatarVersion: string | null;
};

@Injectable()
export class WorkspaceRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async create(
    organizationId: OrganizationId,
    name: string,
    createdBy: UserId,
    root: { id: BoardId; state: Uint8Array; stateVector: Uint8Array },
  ): Promise<WorkspaceWithRoot> {
    const workspaceId = newWorkspaceId();

    return this.db.transaction(async (tx) => {
      const [workspace] = await tx
        .insert(workspaces)
        .values({ id: workspaceId, organizationId, name, createdBy })
        .returning();

      if (!workspace) throw new Error('Insert into workspaces returned no row');

      await tx.insert(workspaceMembers).values({ workspaceId, userId: createdBy, role: 'owner' });

      await tx
        .insert(boards)
        .values({ id: root.id, workspaceId, parentBoardId: null, title: name });
      await tx
        .insert(boardDocuments)
        .values({ boardId: root.id, state: root.state, stateVector: root.stateVector });

      return { ...workspace, rootBoardId: root.id, rootIcon: null, rootIconColor: null };
    });
  }

  // Inner join: a workspace without a root board is broken and is never returned.
  private selectWithRoot() {
    return this.db
      .select({
        workspace: workspaces,
        rootBoardId: boards.id,
        rootIcon: boards.icon,
        rootIconColor: boards.iconColor,
      })
      .from(workspaces)
      .innerJoin(
        boards,
        and(
          eq(boards.workspaceId, workspaces.id),
          isNull(boards.parentBoardId),
          isNull(boards.deletedAt),
        ),
      );
  }

  async findById(id: WorkspaceId): Promise<WorkspaceWithRoot | null> {
    const [row] = await this.selectWithRoot()
      .where(and(eq(workspaces.id, id), isNull(workspaces.deletedAt)))
      .limit(1);
    return row ? toWorkspaceWithRoot(row) : null;
  }

  async rename(id: WorkspaceId, name: string): Promise<WorkspaceWithRoot | null> {
    await this.db.transaction(async (tx) => {
      await tx
        .update(workspaces)
        .set({ name, updatedAt: new Date() })
        .where(and(eq(workspaces.id, id), isNull(workspaces.deletedAt)));

      await tx
        .update(boards)
        .set({ title: name, updatedAt: new Date() })
        .where(
          and(eq(boards.workspaceId, id), isNull(boards.parentBoardId), isNull(boards.deletedAt)),
        );
    });

    return this.findById(id);
  }

  async boardIdsOf(id: WorkspaceId): Promise<BoardId[]> {
    const rows = await this.db
      .select({ id: boards.id })
      .from(boards)
      .where(and(eq(boards.workspaceId, id), isNull(boards.deletedAt)));
    return rows.map((row) => row.id as BoardId);
  }

  async softDelete(id: WorkspaceId, deletedBy: UserId | null): Promise<void> {
    await this.db
      .update(workspaces)
      .set({ deletedAt: new Date(), deletedBy })
      .where(and(eq(workspaces.id, id), isNull(workspaces.deletedAt)));
  }

  async listReachableBy(userId: UserId): Promise<WorkspaceWithRoot[]> {
    const directly = exists(
      this.db
        .select({ one: sql`1` })
        .from(workspaceMembers)
        .where(
          and(eq(workspaceMembers.workspaceId, workspaces.id), eq(workspaceMembers.userId, userId)),
        ),
    );

    const viaGroup = exists(
      this.db
        .select({ one: sql`1` })
        .from(workspaceGroupAccess)
        .innerJoin(userGroupMembers, eq(userGroupMembers.groupId, workspaceGroupAccess.groupId))
        .where(
          and(
            eq(workspaceGroupAccess.workspaceId, workspaces.id),
            eq(userGroupMembers.userId, userId),
          ),
        ),
    );

    const rows = await this.selectWithRoot()
      .where(and(isNull(workspaces.deletedAt), or(directly, viaGroup)))
      .orderBy(workspaces.name);
    return rows.map(toWorkspaceWithRoot);
  }

  async listAll(): Promise<WorkspaceWithRoot[]> {
    const rows = await this.selectWithRoot()
      .where(isNull(workspaces.deletedAt))
      .orderBy(workspaces.name);
    return rows.map(toWorkspaceWithRoot);
  }

  async upsertMember(workspaceId: WorkspaceId, userId: UserId, role: WorkspaceRole): Promise<void> {
    await this.db
      .insert(workspaceMembers)
      .values({ workspaceId, userId, role })
      .onConflictDoUpdate({
        target: [workspaceMembers.workspaceId, workspaceMembers.userId],
        set: { role },
      });
  }

  async removeMember(workspaceId: WorkspaceId, userId: UserId): Promise<boolean> {
    const removed = await this.db
      .delete(workspaceMembers)
      .where(
        and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)),
      )
      .returning({ userId: workspaceMembers.userId });
    return removed.length > 0;
  }

  async findMemberRole(workspaceId: WorkspaceId, userId: UserId): Promise<WorkspaceRole | null> {
    const [row] = await this.db
      .select({ role: workspaceMembers.role })
      .from(workspaceMembers)
      .where(
        and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)),
      )
      .limit(1);
    return row?.role ?? null;
  }

  // Ownership through a group can vanish with an edit to the group, so only direct owners count.
  async countDirectOwners(workspaceId: WorkspaceId): Promise<number> {
    const [row] = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(workspaceMembers)
      .where(
        and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.role, 'owner')),
      );
    return row?.count ?? 0;
  }

  async findWorkspacesSolelyOwnedBy(userId: UserId): Promise<WorkspaceId[]> {
    const rows = await this.db
      .select({ id: workspaceMembers.workspaceId })
      .from(workspaceMembers)
      .innerJoin(
        workspaces,
        and(eq(workspaces.id, workspaceMembers.workspaceId), isNull(workspaces.deletedAt)),
      )
      .where(eq(workspaceMembers.role, 'owner'))
      .groupBy(workspaceMembers.workspaceId)
      .having(sql`count(*) = 1 and bool_or(${workspaceMembers.userId} = ${userId})`);

    return rows.map((row) => row.id as WorkspaceId);
  }

  async listMemberCandidates(
    workspaceId: WorkspaceId,
    query: string,
    limit: number,
  ): Promise<MemberCandidateRow[]> {
    const pattern = `%${query.toLowerCase()}%`;

    const alreadyDirect = exists(
      this.db
        .select({ one: sql`1` })
        .from(workspaceMembers)
        .where(
          and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, users.id)),
        ),
    );

    const alreadyViaGroup = exists(
      this.db
        .select({ one: sql`1` })
        .from(workspaceGroupAccess)
        .innerJoin(userGroupMembers, eq(userGroupMembers.groupId, workspaceGroupAccess.groupId))
        .where(
          and(
            eq(workspaceGroupAccess.workspaceId, workspaceId),
            eq(userGroupMembers.userId, users.id),
          ),
        ),
    );

    return this.db
      .select({
        userId: users.id,
        displayName: users.displayName,
        email: users.email,
        avatarVersion: users.avatarVersion,
      })
      .from(users)
      .where(
        and(
          isNull(users.deletedAt),
          eq(users.isActive, true),
          or(ilike(users.email, pattern), ilike(users.displayName, pattern)),
          not(alreadyDirect),
          not(alreadyViaGroup),
        ),
      )
      .orderBy(users.displayName)
      .limit(limit);
  }

  async mentionNames(
    workspaceId: WorkspaceId,
    personIds: string[],
    placeIds: string[],
  ): Promise<{ people: Record<string, string>; places: Record<string, string> }> {
    const [personRows, placeRows] = await Promise.all([
      personIds.length === 0
        ? Promise.resolve([])
        : this.db
            .select({ id: users.id, name: users.displayName })
            .from(users)
            .where(inArray(users.id, personIds)),
      placeIds.length === 0
        ? Promise.resolve([])
        : this.db
            .select({ id: boards.id, title: boards.title })
            .from(boards)
            .where(and(eq(boards.workspaceId, workspaceId), inArray(boards.id, placeIds))),
    ]);
    return {
      people: Object.fromEntries(personRows.map((row) => [row.id, row.name])),
      places: Object.fromEntries(placeRows.map((row) => [row.id, row.title])),
    };
  }

  async listAccess(workspaceId: WorkspaceId): Promise<WorkspaceAccessRow[]> {
    const direct = this.db
      .select({
        userId: users.id,
        displayName: users.displayName,
        email: users.email,
        avatarVersion: users.avatarVersion,
        directRole: sql<WorkspaceRole | null>`${workspaceMembers.role}`,
        groupId: sql<string | null>`null::uuid`,
        groupName: sql<string | null>`null::text`,
        groupRole: sql<WorkspaceRole | null>`null::text`,
      })
      .from(workspaceMembers)
      .innerJoin(users, and(eq(users.id, workspaceMembers.userId), isNull(users.deletedAt)))
      .where(eq(workspaceMembers.workspaceId, workspaceId));

    const viaGroups = this.db
      .select({
        userId: users.id,
        displayName: users.displayName,
        email: users.email,
        avatarVersion: users.avatarVersion,
        directRole: sql<WorkspaceRole | null>`null::text`,
        groupId: sql<string | null>`${userGroups.id}`,
        groupName: sql<string | null>`${userGroups.name}`,
        groupRole: sql<WorkspaceRole | null>`${workspaceGroupAccess.role}`,
      })
      .from(workspaceGroupAccess)
      .innerJoin(userGroupMembers, eq(userGroupMembers.groupId, workspaceGroupAccess.groupId))
      .innerJoin(userGroups, eq(userGroups.id, workspaceGroupAccess.groupId))
      .innerJoin(users, and(eq(users.id, userGroupMembers.userId), isNull(users.deletedAt)))
      .where(eq(workspaceGroupAccess.workspaceId, workspaceId));

    return [...(await direct), ...(await viaGroups)];
  }

  async upsertGroupAccess(
    workspaceId: WorkspaceId,
    groupId: UserGroupId,
    role: WorkspaceRole,
  ): Promise<void> {
    await this.db
      .insert(workspaceGroupAccess)
      .values({ workspaceId, groupId, role })
      .onConflictDoUpdate({
        target: [workspaceGroupAccess.workspaceId, workspaceGroupAccess.groupId],
        set: { role },
      });
  }

  async removeGroupAccess(workspaceId: WorkspaceId, groupId: UserGroupId): Promise<boolean> {
    const removed = await this.db
      .delete(workspaceGroupAccess)
      .where(
        and(
          eq(workspaceGroupAccess.workspaceId, workspaceId),
          eq(workspaceGroupAccess.groupId, groupId),
        ),
      )
      .returning({ groupId: workspaceGroupAccess.groupId });
    return removed.length > 0;
  }

  async listGroupAccess(workspaceId: WorkspaceId) {
    return this.db
      .select({
        groupId: userGroups.id,
        groupName: userGroups.name,
        role: workspaceGroupAccess.role,
        createdAt: workspaceGroupAccess.createdAt,
        memberCount: sql<number>`(
          select count(*)::int from ${userGroupMembers}
          where ${userGroupMembers.groupId} = ${userGroups.id}
        )`,
      })
      .from(workspaceGroupAccess)
      .innerJoin(userGroups, eq(userGroups.id, workspaceGroupAccess.groupId))
      .where(eq(workspaceGroupAccess.workspaceId, workspaceId))
      .orderBy(userGroups.name);
  }
}
