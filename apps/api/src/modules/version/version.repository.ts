import {
  newBoardVersionId,
  type BoardId,
  type BoardVersionId,
  type UserId,
} from '@moodynote/shared-types';
import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, isNull, lt, or, sql } from 'drizzle-orm';
import { DATABASE, type Database } from '../../database/database.module';
import { boardDocuments, boards, boardVersions, users } from '../../database/schema';

const VERSION_ROUND_LOCK_KEY = 66_073;

export type VersionListing = {
  id: string;
  label: string | null;
  manual: boolean;
  elementCount: number;
  createdAt: Date;
  createdById: string | null;
  createdByName: string | null;
};

export type NewVersion = {
  boardId: BoardId;
  state: Uint8Array;
  label: string | null;
  manual: boolean;
  elementCount: number;
  createdBy: UserId | null;
};

@Injectable()
export class VersionRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async tryRunExclusively(runRound: () => Promise<void>): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [lockAttempt] = await tx.execute<{ locked: boolean }>(
        sql`select pg_try_advisory_xact_lock(${VERSION_ROUND_LOCK_KEY}) as locked`,
      );
      if (lockAttempt?.locked !== true) return false;
      await runRound();
      return true;
    });
  }

  async insert(version: NewVersion): Promise<string> {
    const id = newBoardVersionId();
    await this.db.insert(boardVersions).values({
      id,
      boardId: version.boardId,
      state: version.state,
      label: version.label,
      isManualCheckpoint: version.manual,
      elementCount: version.elementCount,
      createdBy: version.createdBy,
    });
    return id;
  }

  async list(boardId: BoardId): Promise<VersionListing[]> {
    return this.db
      .select({
        id: boardVersions.id,
        label: boardVersions.label,
        manual: boardVersions.isManualCheckpoint,
        elementCount: boardVersions.elementCount,
        createdAt: boardVersions.createdAt,
        createdById: users.id,
        createdByName: users.displayName,
      })
      .from(boardVersions)
      .leftJoin(users, and(eq(users.id, boardVersions.createdBy), isNull(users.deletedAt)))
      .where(eq(boardVersions.boardId, boardId))
      .orderBy(desc(boardVersions.createdAt));
  }

  async findListing(boardId: BoardId, id: BoardVersionId): Promise<VersionListing | null> {
    const rows = await this.list(boardId);
    return rows.find((row) => row.id === id) ?? null;
  }

  async findState(boardId: BoardId, id: BoardVersionId): Promise<Uint8Array | null> {
    const [row] = await this.db
      .select({ state: boardVersions.state })
      .from(boardVersions)
      .where(and(eq(boardVersions.id, id), eq(boardVersions.boardId, boardId)))
      .limit(1);
    return row?.state ?? null;
  }

  async latestState(boardId: string): Promise<Uint8Array | null> {
    const [row] = await this.db
      .select({ state: boardVersions.state })
      .from(boardVersions)
      .where(eq(boardVersions.boardId, boardId))
      .orderBy(desc(boardVersions.createdAt))
      .limit(1);
    return row?.state ?? null;
  }

  async findKeeping(
    boardId: BoardId,
    id: BoardVersionId,
  ): Promise<{ manual: boolean; createdBy: string | null } | null> {
    const [row] = await this.db
      .select({ manual: boardVersions.isManualCheckpoint, createdBy: boardVersions.createdBy })
      .from(boardVersions)
      .where(and(eq(boardVersions.id, id), eq(boardVersions.boardId, boardId)))
      .limit(1);
    return row ?? null;
  }

  async name(
    boardId: BoardId,
    id: BoardVersionId,
    label: string,
    keeper: UserId | null,
  ): Promise<void> {
    await this.db
      .update(boardVersions)
      .set(keeper === null ? { label } : { label, isManualCheckpoint: true, createdBy: keeper })
      .where(and(eq(boardVersions.id, id), eq(boardVersions.boardId, boardId)));
  }

  async deleteManual(boardId: BoardId, id: BoardVersionId): Promise<boolean> {
    const rows = await this.db
      .delete(boardVersions)
      .where(
        and(
          eq(boardVersions.id, id),
          eq(boardVersions.boardId, boardId),
          eq(boardVersions.isManualCheckpoint, true),
        ),
      )
      .returning({ id: boardVersions.id });
    return rows.length > 0;
  }

  async findDueBoards(
    restedBefore: Date,
    busySince: Date,
    limit: number,
  ): Promise<{ boardId: string; state: Uint8Array }[]> {
    const latestVersionAt = sql`(select max(${boardVersions.createdAt}) from ${boardVersions} where ${boardVersions.boardId} = ${boardDocuments.boardId})`;
    return this.db
      .select({ boardId: boardDocuments.boardId, state: boardDocuments.state })
      .from(boardDocuments)
      .innerJoin(boards, and(eq(boards.id, boardDocuments.boardId), isNull(boards.deletedAt)))
      .where(
        and(
          // Leaves out a board nobody has written in since it was made.
          sql`${boardDocuments.updatedAt} > ${boards.createdAt} + interval '1 second'`,
          sql`${boardDocuments.updatedAt} > coalesce(${latestVersionAt}, '-infinity'::timestamptz)`,
          or(
            lt(boardDocuments.updatedAt, restedBefore),
            sql`coalesce(${latestVersionAt}, ${boards.createdAt}) < ${busySince.toISOString()}::timestamptz`,
          ),
        ),
      )
      .limit(limit);
  }

  async prune(keptAfter: Date, thinnedBefore: Date): Promise<void> {
    await this.db
      .delete(boardVersions)
      .where(
        and(eq(boardVersions.isManualCheckpoint, false), lt(boardVersions.createdAt, keptAfter)),
      );
    await this.db.execute(sql`
      delete from ${boardVersions} where ${boardVersions.id} in (
        select id from (
          select id, row_number() over (
            partition by board_id, date_trunc('day', created_at at time zone 'UTC')
            order by created_at desc
          ) as place
          from ${boardVersions}
          where is_manual_checkpoint = false and created_at < ${thinnedBefore.toISOString()}::timestamptz
        ) ranked where place > 1
      )`);
  }
}
