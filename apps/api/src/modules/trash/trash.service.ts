import {
  THUMBNAIL_THEMES,
  videoStorageKeys,
  type BoardId,
  type ElementId,
  type ElementType,
  type RichTextNode,
  type TrashedBoard,
  type TrashedCard,
  type TrashedWorkspace,
  type UserId,
  type WorkspaceId,
} from '@moodynote/shared-types';
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { BoardNotFoundError, WorkspaceNotFoundError } from '../../common/errors/app-error';
import { ENV } from '../../config/config.module';
import type { Env } from '../../config/env';
import { StorageService } from '../../storage/storage.service';
import { variantKey } from '../asset/image-variants';
import { AuditService } from '../audit/audit.service';
import { pathOf } from '../board/board-path';
import { thumbnailStorageKey } from '../board/board-thumbnail.service';
import { InstanceRepository } from '../instance/instance.repository';
import { RealtimeNotifier } from '../realtime/realtime-notifier';
import { WorkspaceRepository } from '../workspace/workspace.repository';
import { TrashRepository, type PurgedBoard, type StoredFile } from './trash.repository';

const DAY_MS = 24 * 60 * 60_000;

const deletedBy = (row: {
  deletedById: string | null;
  deletedByName: string | null;
}): TrashedBoard['deletedBy'] =>
  row.deletedById === null || row.deletedByName === null
    ? null
    : { id: row.deletedById as UserId, name: row.deletedByName };

export const storageKeysOf = ({ storageKey, metadata }: StoredFile): string[] => {
  const keys = new Set<string>();
  const addWithVariants = (key: string) => {
    keys.add(key);
    for (const variant of metadata.variants ?? []) keys.add(variantKey(key, variant.width));
  };
  addWithVariants(storageKey);
  if (metadata.video !== undefined) {
    const { original, converted } = videoStorageKeys(storageKey.replace(/\.(original|mp4)$/, ''));
    addWithVariants(original);
    addWithVariants(converted);
  }
  return [...keys];
};

@Injectable()
export class TrashService {
  private readonly logger = new Logger(TrashService.name);

  constructor(
    private readonly trash: TrashRepository,
    private readonly instance: InstanceRepository,
    private readonly workspaces: WorkspaceRepository,
    private readonly storage: StorageService,
    private readonly realtime: RealtimeNotifier,
    private readonly audit: AuditService,
  ) {}

  async boards(workspaceId: WorkspaceId): Promise<TrashedBoard[]> {
    const retentionDays = await this.keptDays();
    const rows = await this.trash.trashedBoards(workspaceId);
    const ancestors = await this.trash.findAncestorBoards(rows.map((row) => row.parentBoardId));
    return rows.map((row) => ({
      id: row.id as BoardId,
      title: row.title,
      icon: row.icon,
      iconColor: row.iconColor,
      path: pathOf(row, ancestors),
      thumbnailVersion: row.thumbnailVersion,
      boardCount: row.boardCount,
      deletedBy: deletedBy(row),
      deletedAt: new Date(row.deletedAt).toISOString(),
      goesAt: new Date(new Date(row.deletedAt).getTime() + retentionDays * DAY_MS).toISOString(),
    }));
  }

  async restoreBoard(workspaceId: WorkspaceId, boardId: BoardId): Promise<void> {
    const restored = await this.trash.restoreBoard(workspaceId, boardId);
    if (restored === null) throw new BoardNotFoundError(boardId);
    await this.realtime.boardsChanged(workspaceId, await this.workspaces.boardIdsOf(workspaceId));
    await this.audit.record('board.restored', {
      targetType: 'board',
      targetId: boardId,
      metadata: { workspaceId, moved: restored.moved },
    });
  }

  async purgeBoard(workspaceId: WorkspaceId, boardId: BoardId): Promise<void> {
    const gone = await this.trash.purgeBoard(workspaceId, boardId);
    if (gone === null) throw new BoardNotFoundError(boardId);
    await this.removePictures(gone.boards);
    await this.audit.record('board.purged', {
      targetType: 'board',
      targetId: boardId,
      metadata: { title: gone.title, workspaceId, boards: gone.boards.length },
    });
  }

  async cards(boardId: BoardId): Promise<TrashedCard[]> {
    const retentionDays = await this.keptDays();
    return (await this.trash.trashedCards(boardId)).map((row) => ({
      id: row.id as ElementId,
      type: row.type as ElementType,
      parentElementId: row.parentElementId as ElementId | null,
      x: row.x,
      y: row.y,
      width: row.width,
      height: row.height,
      rotation: row.rotation,
      locked: row.locked,
      tags: row.tags ?? [],
      data: row.data,
      content: row.content as RichTextNode[] | null,
      label: row.label ?? '',
      linkedBoardId: row.linkedBoardId as BoardId | null,
      deletedAt: new Date(row.deletedAt).toISOString(),
      goesAt: new Date(new Date(row.deletedAt).getTime() + retentionDays * DAY_MS).toISOString(),
    }));
  }

  purgeCards(boardId: BoardId, ids: readonly ElementId[]): Promise<number> {
    return this.trash.purgeCards(boardId, ids);
  }

  async workspacesInTrash(): Promise<TrashedWorkspace[]> {
    const retentionDays = await this.keptDays();
    return (await this.trash.trashedWorkspaces()).map((row) => ({
      id: row.id as WorkspaceId,
      name: row.name,
      boardCount: row.boardCount,
      deletedBy: deletedBy(row),
      deletedAt: new Date(row.deletedAt).toISOString(),
      goesAt: new Date(new Date(row.deletedAt).getTime() + retentionDays * DAY_MS).toISOString(),
    }));
  }

  async restoreWorkspace(workspaceId: WorkspaceId): Promise<void> {
    if (!(await this.trash.restoreWorkspace(workspaceId))) {
      throw new WorkspaceNotFoundError(workspaceId);
    }
    await this.audit.record('workspace.restored', {
      targetType: 'workspace',
      targetId: workspaceId,
    });
  }

  async purgeWorkspace(workspaceId: WorkspaceId): Promise<void> {
    const name = await this.dropWorkspace(workspaceId);
    if (name === null) throw new WorkspaceNotFoundError(workspaceId);
    await this.audit.record('workspace.purged', {
      targetType: 'workspace',
      targetId: workspaceId,
      metadata: { name },
    });
  }

  async round(now = new Date()): Promise<void> {
    try {
      const settings = await this.instance.getSettings();
      const cutoff = new Date(now.getTime() - settings.retentionGracePeriodDays * DAY_MS);
      for (const workspaceId of await this.trash.expiredWorkspaces(cutoff)) {
        await this.dropWorkspace(workspaceId);
      }
      await this.removePictures(await this.trash.purgeExpiredBoards(cutoff));
      await this.trash.purgeExpiredCards(cutoff);

      // Files outlive the kept versions too, so a version brought back still finds its pictures.
      const fileRetentionDays = Math.max(
        settings.retentionGracePeriodDays,
        settings.history.keepDailyDays,
        Math.ceil(settings.history.keepAllHours / 24),
      );
      await this.removeFiles(
        await this.trash.sweepFiles(now, new Date(now.getTime() - fileRetentionDays * DAY_MS)),
      );
    } catch (error) {
      this.logger.warn({ err: error }, 'A round of the trash failed');
    }
  }

  private async dropWorkspace(workspaceId: WorkspaceId): Promise<string | null> {
    const gone = await this.trash.purgeWorkspace(workspaceId);
    if (gone === null) return null;
    await this.removeFiles(gone.files);
    await this.removePictures(gone.boards);
    return gone.name;
  }

  private async keptDays(): Promise<number> {
    return (await this.instance.getSettings()).retentionGracePeriodDays;
  }

  private async removeObjects(keys: string[]): Promise<void> {
    const results = await Promise.allSettled(keys.map((key) => this.storage.delete(key)));
    const failed = results.filter((result) => result.status === 'rejected').length;
    if (failed > 0) this.logger.warn({ failed }, 'Objects of the trash stayed in storage');
  }

  private removeFiles(files: StoredFile[]): Promise<void> {
    return this.removeObjects(files.flatMap(storageKeysOf));
  }

  private removePictures(boards: PurgedBoard[]): Promise<void> {
    return this.removeObjects(
      boards
        .filter((board) => board.hasPictures)
        .flatMap((board) => THUMBNAIL_THEMES.map((theme) => thumbnailStorageKey(board.id, theme))),
    );
  }
}

const ROUND_INTERVAL_MS = 60 * 60_000;

@Injectable()
export class TrashKeeper implements OnApplicationBootstrap, OnModuleDestroy {
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly trash: TrashService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onApplicationBootstrap(): void {
    if (this.env.NODE_ENV === 'test') return;
    void this.trash.round();
    this.timer = setInterval(() => void this.trash.round(), ROUND_INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer !== null) clearInterval(this.timer);
  }
}
