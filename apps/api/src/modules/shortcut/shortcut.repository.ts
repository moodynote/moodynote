import {
  newFavoriteId,
  MAX_RECENT_BOARDS,
  type BoardId,
  type UserId,
  type WorkspaceId,
} from '@moodynote/shared-types';
import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';
import { DATABASE, type Database } from '../../database/database.module';
import { boardAccess, boards, userFavorites, workspaces } from '../../database/schema';
import { findAncestorBoards, type AncestorBoardRow } from '../board/board-path';

export type ShortcutRow = {
  boardId: string;
  title: string;
  icon: string | null;
  iconColor: string | null;
  parentBoardId: string | null;
  thumbnailVersion: number | null;
  workspaceId: string;
  workspaceName: string;
  openedAt: Date | null;
};

@Injectable()
export class ShortcutRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async markOpened(userId: UserId, boardId: BoardId, at: Date): Promise<void> {
    await this.db
      .insert(boardAccess)
      .values({ userId, boardId, lastOpenedAt: at })
      .onConflictDoUpdate({
        target: [boardAccess.userId, boardAccess.boardId],
        set: { lastOpenedAt: at },
      });
  }

  async favoriteBoard(userId: UserId, boardId: BoardId): Promise<void> {
    await this.db
      .insert(userFavorites)
      .values({ id: newFavoriteId(), userId, boardId })
      .onConflictDoNothing({
        target: [userFavorites.userId, userFavorites.boardId],
        where: sql`${userFavorites.boardId} is not null`,
      });
  }

  async unfavoriteBoard(userId: UserId, boardId: BoardId): Promise<void> {
    await this.db
      .delete(userFavorites)
      .where(and(eq(userFavorites.userId, userId), eq(userFavorites.boardId, boardId)));
  }

  async favoriteWorkspace(userId: UserId, workspaceId: WorkspaceId): Promise<void> {
    await this.db
      .insert(userFavorites)
      .values({ id: newFavoriteId(), userId, workspaceId })
      .onConflictDoNothing({
        target: [userFavorites.userId, userFavorites.workspaceId],
        where: sql`${userFavorites.workspaceId} is not null`,
      });
  }

  async unfavoriteWorkspace(userId: UserId, workspaceId: WorkspaceId): Promise<void> {
    await this.db
      .delete(userFavorites)
      .where(and(eq(userFavorites.userId, userId), eq(userFavorites.workspaceId, workspaceId)));
  }

  private selectBoards() {
    return {
      boardId: boards.id,
      title: boards.title,
      icon: boards.icon,
      iconColor: boards.iconColor,
      parentBoardId: boards.parentBoardId,
      thumbnailVersion: boards.thumbnailVersion,
      workspaceId: workspaces.id,
      workspaceName: workspaces.name,
    };
  }

  async recentBoards(
    userId: UserId,
    reachableWorkspaceIds: readonly string[],
  ): Promise<ShortcutRow[]> {
    if (reachableWorkspaceIds.length === 0) return [];
    return this.db
      .select({ ...this.selectBoards(), openedAt: boardAccess.lastOpenedAt })
      .from(boardAccess)
      .innerJoin(boards, and(eq(boards.id, boardAccess.boardId), isNull(boards.deletedAt)))
      .innerJoin(
        workspaces,
        and(eq(workspaces.id, boards.workspaceId), isNull(workspaces.deletedAt)),
      )
      .where(
        and(eq(boardAccess.userId, userId), inArray(workspaces.id, [...reachableWorkspaceIds])),
      )
      .orderBy(desc(boardAccess.lastOpenedAt))
      .limit(MAX_RECENT_BOARDS);
  }

  async favoriteBoards(
    userId: UserId,
    reachableWorkspaceIds: readonly string[],
  ): Promise<ShortcutRow[]> {
    if (reachableWorkspaceIds.length === 0) return [];
    return this.db
      .select({ ...this.selectBoards(), openedAt: boardAccess.lastOpenedAt })
      .from(userFavorites)
      .innerJoin(boards, and(eq(boards.id, userFavorites.boardId), isNull(boards.deletedAt)))
      .innerJoin(
        workspaces,
        and(eq(workspaces.id, boards.workspaceId), isNull(workspaces.deletedAt)),
      )
      .leftJoin(
        boardAccess,
        and(eq(boardAccess.boardId, boards.id), eq(boardAccess.userId, userId)),
      )
      .where(
        and(eq(userFavorites.userId, userId), inArray(workspaces.id, [...reachableWorkspaceIds])),
      )
      .orderBy(asc(userFavorites.createdAt));
  }

  findAncestorBoards(
    parentIds: readonly (string | null)[],
  ): Promise<Map<string, AncestorBoardRow>> {
    return findAncestorBoards(this.db, parentIds);
  }

  async favoriteWorkspaceIds(
    userId: UserId,
    reachableWorkspaceIds: readonly string[],
  ): Promise<string[]> {
    if (reachableWorkspaceIds.length === 0) return [];
    const rows = await this.db
      .select({ workspaceId: userFavorites.workspaceId })
      .from(userFavorites)
      .where(
        and(
          eq(userFavorites.userId, userId),
          isNotNull(userFavorites.workspaceId),
          inArray(userFavorites.workspaceId, [...reachableWorkspaceIds]),
        ),
      )
      .orderBy(asc(userFavorites.createdAt));
    return rows.flatMap((row) => (row.workspaceId === null ? [] : [row.workspaceId]));
  }
}
