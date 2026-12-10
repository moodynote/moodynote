import {
  WEBHOOK_FAILURES_BEFORE_PAUSE,
  type WebhookEvent,
  type WebhookState,
  type WorkspaceId,
} from '@moodynote/shared-types';
import { Inject, Injectable } from '@nestjs/common';
import { and, arrayContains, asc, count, eq, inArray, isNull, sql } from 'drizzle-orm';
import { DATABASE, type Database } from '../../database/database.module';
import { boards, users, webhooks, workspaces, type WebhookRow } from '../../database/schema';

export type BoardPlace = {
  workspace: { id: string; name: string };
  board: { id: string; title: string };
};

const MAX_ERROR_LENGTH = 300;

@Injectable()
export class WebhookRepository {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async list(workspaceId: WorkspaceId): Promise<WebhookRow[]> {
    return this.db
      .select()
      .from(webhooks)
      .where(eq(webhooks.workspaceId, workspaceId))
      .orderBy(asc(webhooks.createdAt));
  }

  async countIn(workspaceId: WorkspaceId): Promise<number> {
    const [row] = await this.db
      .select({ count: count() })
      .from(webhooks)
      .where(eq(webhooks.workspaceId, workspaceId));
    return row?.count ?? 0;
  }

  async find(workspaceId: WorkspaceId, id: string): Promise<WebhookRow | null> {
    const [row] = await this.db
      .select()
      .from(webhooks)
      .where(and(eq(webhooks.id, id), eq(webhooks.workspaceId, workspaceId)));
    return row ?? null;
  }

  async findById(id: string): Promise<WebhookRow | null> {
    const [row] = await this.db.select().from(webhooks).where(eq(webhooks.id, id));
    return row ?? null;
  }

  async insert(row: typeof webhooks.$inferInsert): Promise<WebhookRow> {
    const [inserted] = await this.db.insert(webhooks).values(row).returning();
    if (inserted === undefined) throw new Error('Insert into webhooks returned no row');
    return inserted;
  }

  async update(
    id: string,
    change: { events?: WebhookEvent[]; state?: WebhookState; failures?: number },
  ): Promise<WebhookRow | null> {
    const [row] = await this.db.update(webhooks).set(change).where(eq(webhooks.id, id)).returning();
    return row ?? null;
  }

  async remove(workspaceId: WorkspaceId, id: string): Promise<WebhookRow | null> {
    const [row] = await this.db
      .delete(webhooks)
      .where(and(eq(webhooks.id, id), eq(webhooks.workspaceId, workspaceId)))
      .returning();
    return row ?? null;
  }

  async listening(
    boardId: string,
    event: WebhookEvent,
  ): Promise<{ place: BoardPlace; webhookIds: string[] } | null> {
    const rows = await this.db
      .select({
        webhookId: webhooks.id,
        workspaceId: workspaces.id,
        workspaceName: workspaces.name,
        boardTitle: boards.title,
      })
      .from(boards)
      .innerJoin(workspaces, eq(workspaces.id, boards.workspaceId))
      .innerJoin(webhooks, eq(webhooks.workspaceId, workspaces.id))
      .where(
        and(
          eq(boards.id, boardId),
          isNull(boards.deletedAt),
          isNull(workspaces.deletedAt),
          eq(webhooks.state, 'active'),
          arrayContains(webhooks.events, [event]),
        ),
      );
    const first = rows[0];
    if (first === undefined) return null;
    return {
      place: {
        workspace: { id: first.workspaceId, name: first.workspaceName },
        board: { id: boardId, title: first.boardTitle },
      },
      webhookIds: rows.map((row) => row.webhookId),
    };
  }

  async namesOf(ids: readonly string[]): Promise<Map<string, string>> {
    if (ids.length === 0) return new Map();
    const rows = await this.db
      .select({ id: users.id, name: users.displayName })
      .from(users)
      .where(inArray(users.id, [...ids]));
    return new Map(rows.map((row) => [row.id, row.name]));
  }

  async workspaceName(workspaceId: string): Promise<string | null> {
    const [row] = await this.db
      .select({ name: workspaces.name })
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId));
    return row?.name ?? null;
  }

  async markDelivered(id: string, deliveredAt: Date): Promise<void> {
    await this.db
      .update(webhooks)
      .set({ failures: 0, lastDeliveredAt: deliveredAt })
      .where(eq(webhooks.id, id));
  }

  async markTryFailed(id: string, error: string): Promise<void> {
    await this.db
      .update(webhooks)
      .set({ lastError: error.slice(0, MAX_ERROR_LENGTH) })
      .where(eq(webhooks.id, id));
  }

  async markEventLost(id: string, error: string): Promise<void> {
    await this.db
      .update(webhooks)
      .set({
        failures: sql`${webhooks.failures} + 1`,
        lastError: error.slice(0, MAX_ERROR_LENGTH),
        state: sql`case when ${webhooks.failures} + 1 >= ${WEBHOOK_FAILURES_BEFORE_PAUSE} and ${webhooks.state} = 'active' then 'failing' else ${webhooks.state} end`,
      })
      .where(eq(webhooks.id, id));
  }
}
