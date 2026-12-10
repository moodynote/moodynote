import { boardDocOf, changedElementCount, elementCount, getBoardId } from '@moodynote/board-doc';
import {
  hasWorkspaceRole,
  type BoardId,
  type BoardVersion,
  type BoardVersionId,
  type GlobalRole,
  type HistorySettings,
  type UserId,
  type WorkspaceRole,
} from '@moodynote/shared-types';
import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { VersionKeeperOnlyError, VersionNotFoundError } from '../../common/errors/app-error';
import { ENV } from '../../config/config.module';
import type { Env } from '../../config/env';
import { InstanceRepository } from '../instance/instance.repository';
import { WebhookService } from '../webhook/webhook.service';
import { VersionRepository, type VersionListing } from './version.repository';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** Durations in milliseconds. */
export const historyClock = (history: HistorySettings) => {
  const keepAll = history.keepAllHours * HOUR_MS;
  return {
    rest: history.restMinutes * MINUTE_MS,
    busy: history.busyMinutes * MINUTE_MS,
    keepAll,
    keepDaily: Math.max(keepAll, history.keepDailyDays * DAY_MS),
  };
};

const ROUND_INTERVAL_MS = 60_000;
const BOARDS_PER_ROUND = 50;

export const toBoardVersion = (row: VersionListing): BoardVersion => ({
  id: row.id as BoardVersionId,
  label: row.label,
  manual: row.manual,
  elementCount: row.elementCount,
  createdAt: row.createdAt.toISOString(),
  createdBy:
    row.createdById === null || row.createdByName === null
      ? null
      : { id: row.createdById as UserId, name: row.createdByName },
});

// Null when the state is not one of this board.
const countElements = (boardId: string, state: Uint8Array): number | null => {
  try {
    const doc = boardDocOf(state);
    const stateBoardId = getBoardId(doc);
    const count = elementCount(doc);
    doc.destroy();
    return stateBoardId === null || stateBoardId === boardId ? count : null;
  } catch {
    return null;
  }
};

export type VersionActor = { id: UserId; role: WorkspaceRole; globalRole: GlobalRole };

const oversees = (actor: VersionActor): boolean =>
  hasWorkspaceRole(actor.role, 'owner') ||
  actor.globalRole === 'super_admin' ||
  actor.globalRole === 'owner';

@Injectable()
export class VersionService {
  constructor(private readonly versions: VersionRepository) {}

  async list(boardId: BoardId): Promise<BoardVersion[]> {
    return (await this.versions.list(boardId)).map(toBoardVersion);
  }

  async save(
    boardId: BoardId,
    state: Uint8Array,
    label: string | null,
    userId: UserId,
  ): Promise<BoardVersion> {
    const count = countElements(boardId, state);
    if (count === null) throw new BadRequestException('Not a state of this board');
    const id = await this.versions.insert({
      boardId,
      state,
      label,
      manual: true,
      elementCount: count,
      createdBy: userId,
    });
    const saved = await this.versions.findListing(boardId, id as BoardVersionId);
    if (saved === null) throw new VersionNotFoundError(id);
    return toBoardVersion(saved);
  }

  async state(boardId: BoardId, id: BoardVersionId): Promise<Uint8Array> {
    const state = await this.versions.findState(boardId, id);
    if (state === null) throw new VersionNotFoundError(id);
    return state;
  }

  async rename(
    boardId: BoardId,
    actor: VersionActor,
    id: BoardVersionId,
    label: string,
  ): Promise<BoardVersion> {
    const keeping = await this.versions.findKeeping(boardId, id);
    if (keeping === null) throw new VersionNotFoundError(id);
    if (keeping.manual && keeping.createdBy !== actor.id && !oversees(actor)) {
      throw new VersionKeeperOnlyError(id);
    }
    await this.versions.name(boardId, id, label, keeping.manual ? null : actor.id);
    const named = await this.versions.findListing(boardId, id);
    if (named === null) throw new VersionNotFoundError(id);
    return toBoardVersion(named);
  }

  async remove(boardId: BoardId, actor: VersionActor, id: BoardVersionId): Promise<void> {
    const keeping = await this.versions.findKeeping(boardId, id);
    if (!keeping?.manual) throw new VersionNotFoundError(id);
    if (keeping.createdBy !== actor.id && !oversees(actor)) throw new VersionKeeperOnlyError(id);
    if (!(await this.versions.deleteManual(boardId, id))) throw new VersionNotFoundError(id);
  }
}

@Injectable()
export class VersionKeeper implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(VersionKeeper.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly versions: VersionRepository,
    @Inject(ENV) private readonly env: Env,
    private readonly instance: InstanceRepository,
    private readonly webhooks: WebhookService,
  ) {}

  onApplicationBootstrap(): void {
    if (this.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.round(), ROUND_INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer !== null) clearInterval(this.timer);
  }

  async round(now = new Date()): Promise<void> {
    try {
      const clock = historyClock((await this.instance.getSettings()).history);
      await this.versions.tryRunExclusively(async () => {
        const dueBoards = await this.versions.findDueBoards(
          new Date(now.getTime() - clock.rest),
          new Date(now.getTime() - clock.busy),
          BOARDS_PER_ROUND,
        );
        for (const { boardId, state } of dueBoards) {
          const count = countElements(boardId, state);
          if (count === null) continue;
          await this.webhooks.boardRested(boardId, () =>
            this.countChangesSinceLatestVersion(boardId, state),
          );
          await this.versions.insert({
            boardId: boardId as BoardId,
            state,
            label: null,
            manual: false,
            elementCount: count,
            createdBy: null,
          });
        }
        await this.versions.prune(
          new Date(now.getTime() - clock.keepDaily),
          new Date(now.getTime() - clock.keepAll),
        );
      });
    } catch (error) {
      this.logger.warn(
        `A round of versions failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private async countChangesSinceLatestVersion(
    boardId: string,
    state: Uint8Array,
  ): Promise<number> {
    const latestState = await this.versions.latestState(boardId);
    const previousDoc = latestState === null ? null : boardDocOf(latestState);
    const currentDoc = boardDocOf(state);
    try {
      return changedElementCount(previousDoc, currentDoc);
    } finally {
      previousDoc?.destroy();
      currentDoc.destroy();
    }
  }
}
