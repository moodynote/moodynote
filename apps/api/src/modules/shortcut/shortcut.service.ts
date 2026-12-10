import type {
  BoardId,
  BoardShortcut,
  GlobalRole,
  Shortcuts,
  UserId,
  WorkspaceId,
} from '@moodynote/shared-types';
import { Injectable } from '@nestjs/common';
import { pathOf, type AncestorBoardRow } from '../board/board-path';
import { WorkspaceRepository } from '../workspace/workspace.repository';
import { ShortcutRepository, type ShortcutRow } from './shortcut.repository';

type AncestorBoards = ReadonlyMap<string, AncestorBoardRow>;

export const toBoardShortcut = (row: ShortcutRow, ancestors: AncestorBoards): BoardShortcut => ({
  boardId: row.boardId as BoardId,
  title: row.title,
  icon: row.icon,
  iconColor: row.iconColor,
  workspaceId: row.workspaceId as WorkspaceId,
  workspaceName: row.workspaceName,
  isRoot: row.parentBoardId === null,
  path: pathOf(row, ancestors),
  thumbnailVersion: row.thumbnailVersion,
  openedAt: row.openedAt?.toISOString() ?? null,
});

@Injectable()
export class ShortcutService {
  constructor(
    private readonly shortcuts: ShortcutRepository,
    private readonly workspaces: WorkspaceRepository,
  ) {}

  async list(userId: UserId, globalRole: GlobalRole): Promise<Shortcuts> {
    const reachableWorkspaces =
      globalRole === 'super_admin'
        ? await this.workspaces.listAll()
        : await this.workspaces.listReachableBy(userId);
    const reachableWorkspaceIds = reachableWorkspaces.map((workspace) => workspace.id);

    const [favoriteBoards, favoriteWorkspaceIds, recentBoards] = await Promise.all([
      this.shortcuts.favoriteBoards(userId, reachableWorkspaceIds),
      this.shortcuts.favoriteWorkspaceIds(userId, reachableWorkspaceIds),
      this.shortcuts.recentBoards(userId, reachableWorkspaceIds),
    ]);

    const ancestors = await this.shortcuts.findAncestorBoards(
      [...favoriteBoards, ...recentBoards].map((row) => row.parentBoardId),
    );

    return {
      favoriteBoards: favoriteBoards.map((row) => toBoardShortcut(row, ancestors)),
      favoriteWorkspaceIds: favoriteWorkspaceIds as WorkspaceId[],
      recentBoards: recentBoards.map((row) => toBoardShortcut(row, ancestors)),
    };
  }

  markOpened(userId: UserId, boardId: BoardId): Promise<void> {
    return this.shortcuts.markOpened(userId, boardId, new Date());
  }

  setBoardFavorite(userId: UserId, boardId: BoardId, isFavorite: boolean): Promise<void> {
    return isFavorite
      ? this.shortcuts.favoriteBoard(userId, boardId)
      : this.shortcuts.unfavoriteBoard(userId, boardId);
  }

  setWorkspaceFavorite(
    userId: UserId,
    workspaceId: WorkspaceId,
    isFavorite: boolean,
  ): Promise<void> {
    return isFavorite
      ? this.shortcuts.favoriteWorkspace(userId, workspaceId)
      : this.shortcuts.unfavoriteWorkspace(userId, workspaceId);
  }
}
