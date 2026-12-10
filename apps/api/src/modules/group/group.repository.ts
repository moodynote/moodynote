import { newUserGroupId, type UserGroupId, type UserId } from '@moodynote/shared-types';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { DATABASE, type Database } from '../../database/database.module';
import { userGroupMembers, userGroups, users, type UserGroupRow } from '../../database/schema';

export type GroupWithCount = UserGroupRow & { memberCount: number };

@Injectable()
export class GroupRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  private readonly memberCount = sql<number>`(
    select count(*)::int from ${userGroupMembers}
    where ${userGroupMembers.groupId} = ${userGroups.id}
  )`;

  async create(name: string, description: string | null, createdBy: UserId): Promise<UserGroupRow> {
    const [row] = await this.db
      .insert(userGroups)
      .values({ id: newUserGroupId(), name, description, createdBy })
      .returning();

    if (!row) throw new Error('Insert into user_groups returned no row');
    return row;
  }

  async findById(id: UserGroupId): Promise<UserGroupRow | null> {
    const [row] = await this.db.select().from(userGroups).where(eq(userGroups.id, id)).limit(1);
    return row ?? null;
  }

  async list(): Promise<GroupWithCount[]> {
    return this.db
      .select({
        id: userGroups.id,
        name: userGroups.name,
        description: userGroups.description,
        createdBy: userGroups.createdBy,
        createdAt: userGroups.createdAt,
        memberCount: this.memberCount,
      })
      .from(userGroups)
      .orderBy(userGroups.name);
  }

  async update(
    id: UserGroupId,
    patch: { name?: string; description?: string | null },
  ): Promise<UserGroupRow | null> {
    const [row] = await this.db
      .update(userGroups)
      .set(patch)
      .where(eq(userGroups.id, id))
      .returning();
    return row ?? null;
  }

  // Hard delete: a soft-deleted group would keep granting access through its memberships.
  async remove(id: UserGroupId): Promise<string | null> {
    const [removed] = await this.db
      .delete(userGroups)
      .where(eq(userGroups.id, id))
      .returning({ name: userGroups.name });
    return removed?.name ?? null;
  }

  async listMembers(groupId: UserGroupId) {
    return this.db
      .select({
        userId: users.id,
        displayName: users.displayName,
        email: users.email,
        avatarVersion: users.avatarVersion,
        addedAt: userGroupMembers.createdAt,
      })
      .from(userGroupMembers)
      .innerJoin(users, and(eq(users.id, userGroupMembers.userId), isNull(users.deletedAt)))
      .where(eq(userGroupMembers.groupId, groupId))
      .orderBy(users.displayName);
  }

  async addMember(groupId: UserGroupId, userId: UserId): Promise<void> {
    await this.db.insert(userGroupMembers).values({ groupId, userId }).onConflictDoNothing();
  }

  async removeMember(groupId: UserGroupId, userId: UserId): Promise<boolean> {
    const removed = await this.db
      .delete(userGroupMembers)
      .where(and(eq(userGroupMembers.groupId, groupId), eq(userGroupMembers.userId, userId)))
      .returning({ userId: userGroupMembers.userId });
    return removed.length > 0;
  }
}
