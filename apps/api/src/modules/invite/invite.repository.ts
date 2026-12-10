import {
  newInviteId,
  type GlobalRole,
  type InviteId,
  type InviteWorkspace,
  type UserId,
} from '@moodynote/shared-types';
import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, gt, isNull, notExists, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { DATABASE, type Database } from '../../database/database.module';
import {
  invites,
  users,
  workspaceMembers,
  workspaces,
  type InviteRow,
  type UserRow,
} from '../../database/schema';
import { UserRepository, type CreateUserInput } from '../user/user.repository';

export type InviteWithSender = InviteRow & {
  invitedByName: string | null;
  workspaceName: string | null;
};

export type InviteLink = { tokenHash: string; expiresAt: Date; invitedBy: UserId };

const inviter = alias(users, 'inviter');

const isStillWaiting = (db: Database) =>
  and(
    isNull(invites.acceptedAt),
    notExists(
      db
        .select({ one: sql`1` })
        .from(users)
        .where(and(eq(users.email, invites.email), isNull(users.deletedAt))),
    ),
  );

@Injectable()
export class InviteRepository {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    private readonly users: UserRepository,
  ) {}

  private selectWithSender() {
    return this.db
      .select({
        invite: invites,
        invitedByName: inviter.displayName,
        workspaceName: workspaces.name,
      })
      .from(invites)
      .leftJoin(inviter, and(eq(inviter.id, invites.invitedBy), isNull(inviter.deletedAt)))
      .leftJoin(workspaces, eq(workspaces.id, invites.workspaceId));
  }

  async listWaiting(): Promise<InviteWithSender[]> {
    const rows = await this.selectWithSender()
      .where(isStillWaiting(this.db))
      .orderBy(desc(invites.createdAt));
    return rows.map(toInviteWithSender);
  }

  async findWaiting(id: InviteId): Promise<InviteWithSender | null> {
    const [row] = await this.selectWithSender()
      .where(and(eq(invites.id, id), isStillWaiting(this.db)))
      .limit(1);
    return row === undefined ? null : toInviteWithSender(row);
  }

  async findOpenFor(email: string, at: Date): Promise<InviteRow | null> {
    const [row] = await this.db
      .select()
      .from(invites)
      .where(and(eq(invites.email, email), gt(invites.expiresAt, at), isStillWaiting(this.db)))
      .limit(1);
    return row ?? null;
  }

  // Unfiltered, so the caller can tell a used or expired invite apart from an unknown one.
  async findByTokenHash(tokenHash: string): Promise<InviteWithSender | null> {
    const [row] = await this.selectWithSender().where(eq(invites.tokenHash, tokenHash)).limit(1);
    return row === undefined ? null : toInviteWithSender(row);
  }

  // An invite waiting for the address takes the new link, so the one sent before stops working.
  async issue(
    email: string,
    globalRole: GlobalRole,
    workspace: InviteWorkspace | null,
    link: InviteLink,
  ): Promise<InviteRow> {
    const workspaceFields = {
      workspaceId: workspace?.id ?? null,
      workspaceRole: workspace?.role ?? null,
    };
    const [row] = await this.db
      .insert(invites)
      .values({ id: newInviteId(), email, globalRole, ...workspaceFields, ...link })
      .onConflictDoUpdate({
        target: invites.email,
        targetWhere: sql`${invites.acceptedAt} is null`,
        set: { globalRole, ...workspaceFields, ...link },
      })
      .returning();
    if (!row) throw new Error('Insert into invites returned no row');
    return row;
  }

  async isWorkspaceOpen(id: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: workspaces.id })
      .from(workspaces)
      .where(and(eq(workspaces.id, id), isNull(workspaces.deletedAt)))
      .limit(1);
    return row !== undefined;
  }

  async reissue(id: InviteId, link: InviteLink): Promise<boolean> {
    const rows = await this.db
      .update(invites)
      .set(link)
      .where(and(eq(invites.id, id), isNull(invites.acceptedAt)))
      .returning({ id: invites.id });
    return rows.length > 0;
  }

  async setRole(id: InviteId, globalRole: GlobalRole): Promise<boolean> {
    const rows = await this.db
      .update(invites)
      .set({ globalRole })
      .where(and(eq(invites.id, id), isNull(invites.acceptedAt)))
      .returning({ id: invites.id });
    return rows.length > 0;
  }

  // Returns the removed invite's address, or null when none was waiting.
  async remove(id: InviteId): Promise<string | null> {
    const [removed] = await this.db
      .delete(invites)
      .where(and(eq(invites.id, id), isNull(invites.acceptedAt)))
      .returning({ email: invites.email });
    return removed?.email ?? null;
  }

  // Null when the invite was taken, revoked, sent again or expired first.
  async accept(id: InviteId, at: Date, account: CreateUserInput): Promise<UserRow | null> {
    return this.db.transaction(async (transaction) => {
      const [claimedInvite] = await transaction
        .update(invites)
        .set({ acceptedAt: at })
        .where(and(eq(invites.id, id), isNull(invites.acceptedAt), gt(invites.expiresAt, at)))
        .returning({ workspaceId: invites.workspaceId, workspaceRole: invites.workspaceRole });
      if (claimedInvite === undefined) return null;
      const user = await this.users.create(account, transaction);
      if (claimedInvite.workspaceId !== null && claimedInvite.workspaceRole !== null) {
        await transaction.insert(workspaceMembers).values({
          workspaceId: claimedInvite.workspaceId,
          userId: user.id,
          role: claimedInvite.workspaceRole,
        });
      }
      return user;
    });
  }
}

const toInviteWithSender = (row: {
  invite: InviteRow;
  invitedByName: string | null;
  workspaceName: string | null;
}): InviteWithSender => ({
  ...row.invite,
  invitedByName: row.invitedByName,
  workspaceName: row.workspaceName,
});
