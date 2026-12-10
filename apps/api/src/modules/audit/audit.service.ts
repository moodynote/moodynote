import {
  AUDIT_TARGET_BY_METADATA_KEY,
  newAuditLogId,
  type AuditAction,
  type AuditEvent,
  type AuditPage,
  type AuditNameableTarget,
  type AuditQuery,
  type AuditTarget,
  type UserId,
} from '@moodynote/shared-types';
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { requestContext } from '../../common/request-context';
import { ENV } from '../../config/config.module';
import type { Env } from '../../config/env';
import { InstanceRepository } from '../instance/instance.repository';
import { AuditRepository, type AuditListing, type AuditNameableIds } from './audit.repository';

export type AuditEntry = {
  targetType?: AuditTarget;
  targetId?: string | null;
  metadata?: Record<string, string | number | boolean | null>;
  /** Replaces the request's user when set, null included. */
  actorId?: UserId | null;
};

const PAGE_SIZE = 50;

const toEvent = (row: AuditListing): AuditEvent => ({
  id: row.id,
  action: row.action,
  actor:
    row.actorId === null || row.actorName === null
      ? null
      : { id: row.actorId as UserId, name: row.actorName },
  targetType: row.targetType,
  targetId: row.targetId,
  metadata: row.metadata,
  ipAddress: row.ipAddress,
  createdAt: row.createdAt.toISOString(),
});

const NAMEABLE_TARGETS = new Set<string>(Object.values(AUDIT_TARGET_BY_METADATA_KEY));
const isNameableTarget = (target: string | null): target is AuditNameableTarget =>
  target !== null && NAMEABLE_TARGETS.has(target);

// target_id is free text, and a uuid column rejects anything else.
const UUID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const nameableIdsOf = (rows: readonly AuditListing[]): AuditNameableIds => {
  const ids: Record<AuditNameableTarget, Set<string>> = {
    user: new Set(),
    workspace: new Set(),
    group: new Set(),
    board: new Set(),
    invite: new Set(),
  };
  const collectId = (kind: AuditNameableTarget, id: unknown) => {
    if (typeof id === 'string' && UUID_PATTERN.test(id)) ids[kind].add(id);
  };
  for (const row of rows) {
    if (isNameableTarget(row.targetType)) collectId(row.targetType, row.targetId);
    for (const [key, kind] of Object.entries(AUDIT_TARGET_BY_METADATA_KEY))
      collectId(kind, row.metadata[key]);
  }
  return {
    user: [...ids.user],
    workspace: [...ids.workspace],
    group: [...ids.group],
    board: [...ids.board],
    invite: [...ids.invite],
  };
};

const cursorOf = (row: AuditListing): string => `${row.createdAt.toISOString()}_${row.id}`;

const parseCursor = (cursor: string | undefined): { at: Date; id: string } | null => {
  if (cursor === undefined) return null;
  const [at, id] = cursor.split('_');
  const when = new Date(at ?? '');
  return Number.isNaN(when.getTime()) || id === undefined ? null : { at: when, id };
};

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly audits: AuditRepository) {}

  async record(action: AuditAction, entry: AuditEntry = {}): Promise<void> {
    const context = requestContext();
    try {
      await this.audits.insert({
        id: newAuditLogId(),
        action,
        actorId: entry.actorId === undefined ? context.userId : entry.actorId,
        targetType: entry.targetType ?? null,
        targetId: entry.targetId ?? null,
        metadata: entry.metadata ?? {},
        ipAddress: context.ip,
      });
    } catch (error) {
      this.logger.warn(
        `An audit event (${action}) was not recorded: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  async page(query: AuditQuery): Promise<AuditPage> {
    const rows = await this.audits.page(
      { actor: query.actor, action: query.action },
      parseCursor(query.before),
      PAGE_SIZE + 1,
    );
    const shown = rows.slice(0, PAGE_SIZE);
    const last = shown.at(-1);
    return {
      events: shown.map(toEvent),
      names: await this.audits.names(nameableIdsOf(shown)),
      next: rows.length > PAGE_SIZE && last !== undefined ? cursorOf(last) : null,
    };
  }
}

const PRUNE_INTERVAL_MS = 60 * 60_000;
const DAY_MS = 24 * 60 * 60_000;

@Injectable()
export class AuditKeeper implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(AuditKeeper.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly audits: AuditRepository,
    private readonly instance: InstanceRepository,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onApplicationBootstrap(): void {
    if (this.env.NODE_ENV === 'test') return;
    void this.round();
    this.timer = setInterval(() => void this.round(), PRUNE_INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer !== null) clearInterval(this.timer);
  }

  async round(now = new Date()): Promise<void> {
    try {
      const { auditRetentionDays } = await this.instance.getSettings();
      await this.audits.prune(new Date(now.getTime() - auditRetentionDays * DAY_MS));
    } catch (error) {
      this.logger.warn(
        `A round of the audit log failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
