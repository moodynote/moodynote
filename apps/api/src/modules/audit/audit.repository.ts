import type { AuditAction, AuditNameableTarget, UserId } from '@moodynote/shared-types';
import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, inArray, lt, or } from 'drizzle-orm';
import { DATABASE, type Database } from '../../database/database.module';
import {
  auditLogs,
  boards,
  invites,
  userGroups,
  users,
  workspaces,
  type AuditLogRow,
} from '../../database/schema';

export type AuditListing = AuditLogRow & { actorName: string | null };

export type AuditNameableIds = Record<AuditNameableTarget, string[]>;

type Named = { id: string; name: string };

@Injectable()
export class AuditRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async insert(row: typeof auditLogs.$inferInsert): Promise<void> {
    await this.db.insert(auditLogs).values(row);
  }

  // Paged by time then id, so events of the same millisecond are neither repeated nor skipped.
  async page(
    filter: { actor?: UserId; action?: AuditAction },
    before: { at: Date; id: string } | null,
    limit: number,
  ): Promise<AuditListing[]> {
    const rows = await this.db
      .select({ event: auditLogs, actorName: users.displayName })
      .from(auditLogs)
      .leftJoin(users, eq(users.id, auditLogs.actorId))
      .where(
        and(
          filter.actor === undefined ? undefined : eq(auditLogs.actorId, filter.actor),
          filter.action === undefined ? undefined : eq(auditLogs.action, filter.action),
          before === null
            ? undefined
            : or(
                lt(auditLogs.createdAt, before.at),
                and(eq(auditLogs.createdAt, before.at), lt(auditLogs.id, before.id)),
              ),
        ),
      )
      .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
      .limit(limit);
    return rows.map(({ event, actorName }) => ({ ...event, actorName }));
  }

  async names(ids: AuditNameableIds): Promise<Record<string, string>> {
    const found: Named[] = [];
    if (ids.user.length > 0) {
      found.push(
        ...(await this.db
          .select({ id: users.id, name: users.displayName })
          .from(users)
          .where(inArray(users.id, ids.user))),
      );
    }
    if (ids.workspace.length > 0) {
      found.push(
        ...(await this.db
          .select({ id: workspaces.id, name: workspaces.name })
          .from(workspaces)
          .where(inArray(workspaces.id, ids.workspace))),
      );
    }
    if (ids.group.length > 0) {
      found.push(
        ...(await this.db
          .select({ id: userGroups.id, name: userGroups.name })
          .from(userGroups)
          .where(inArray(userGroups.id, ids.group))),
      );
    }
    if (ids.board.length > 0) {
      found.push(
        ...(await this.db
          .select({ id: boards.id, name: boards.title })
          .from(boards)
          .where(inArray(boards.id, ids.board))),
      );
    }
    if (ids.invite.length > 0) {
      found.push(
        ...(await this.db
          .select({ id: invites.id, name: invites.email })
          .from(invites)
          .where(inArray(invites.id, ids.invite))),
      );
    }
    return Object.fromEntries(found.map(({ id, name }) => [id, name]));
  }

  async prune(keptAfter: Date): Promise<void> {
    await this.db.delete(auditLogs).where(lt(auditLogs.createdAt, keptAfter));
  }
}
