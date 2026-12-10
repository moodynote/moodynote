import {
  WEBHOOKS_MAX,
  newWebhookId,
  type Webhook,
  type WebhookCreate,
  type WebhookCreated,
  type WebhookEvent,
  type WebhookTest,
  type WebhookUpdate,
  type UserId,
  type WorkspaceId,
} from '@moodynote/shared-types';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { randomBytes, randomUUID } from 'node:crypto';
import { sealSecret } from '../../common/crypto/secret-box';
import {
  NotFoundError,
  WebhooksTooManyError,
  WorkspaceNotFoundError,
} from '../../common/errors/app-error';
import { ENV } from '../../config/config.module';
import type { Env } from '../../config/env';
import type { WebhookRow } from '../../database/schema';
import { AuditService } from '../audit/audit.service';
import { WebhookCourier } from './webhook-courier';
import type { WebhookNews } from './webhook-message';
import { WebhookRepository, type BoardPlace } from './webhook.repository';

const MAX_COMMENT_LENGTH = 1000;

const toWebhook = (row: WebhookRow): Webhook => ({
  id: row.id,
  name: row.name,
  host: row.host,
  format: row.format,
  events: row.events,
  state: row.state,
  lastError: row.lastError,
  lastDeliveredAt: row.lastDeliveredAt?.toISOString() ?? null,
  createdAt: row.createdAt.toISOString(),
});

const notFound = (id: string) => new NotFoundError('WEBHOOK_NOT_FOUND', 'Webhook', id);

@Injectable()
export class WebhookService {
  private readonly logger = new Logger(WebhookService.name);

  constructor(
    private readonly webhooks: WebhookRepository,
    private readonly courier: WebhookCourier,
    private readonly audit: AuditService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  async list(workspaceId: WorkspaceId): Promise<Webhook[]> {
    return (await this.webhooks.list(workspaceId)).map(toWebhook);
  }

  async create(
    workspaceId: WorkspaceId,
    actorId: UserId,
    input: WebhookCreate,
  ): Promise<WebhookCreated> {
    if ((await this.webhooks.countIn(workspaceId)) >= WEBHOOKS_MAX) {
      throw new WebhooksTooManyError(WEBHOOKS_MAX);
    }
    const secretKey = this.env.MOODYNOTE_SECRET_KEY;
    const secret = input.format === 'json' ? randomBytes(32).toString('base64url') : null;
    const host = new URL(input.url).host;
    const row = await this.webhooks.insert({
      id: newWebhookId(),
      workspaceId,
      name: input.name,
      urlSealed: sealSecret(secretKey, input.url),
      host,
      format: input.format,
      secretSealed: secret === null ? null : sealSecret(secretKey, secret),
      events: [...new Set(input.events)],
      createdBy: actorId,
    });
    await this.audit.record('webhook.created', {
      targetType: 'webhook',
      targetId: row.id,
      metadata: { workspaceId, name: input.name, host, format: input.format },
    });
    return { ...toWebhook(row), secret };
  }

  async update(workspaceId: WorkspaceId, id: string, input: WebhookUpdate): Promise<Webhook> {
    const row = await this.webhooks.find(workspaceId, id);
    if (row === null) throw notFound(id);
    const updated = await this.webhooks.update(id, {
      ...(input.events === undefined ? {} : { events: [...new Set(input.events)] }),
      ...(input.paused === undefined
        ? {}
        : input.paused
          ? { state: 'paused' as const }
          : { state: 'active' as const, failures: 0 }),
    });
    if (updated === null) throw notFound(id);
    await this.audit.record('webhook.updated', {
      targetType: 'webhook',
      targetId: id,
      metadata: {
        workspaceId,
        name: row.name,
        ...(input.events === undefined ? {} : { events: input.events.join(', ') }),
        ...(input.paused === undefined ? {} : { paused: input.paused }),
      },
    });
    return toWebhook(updated);
  }

  async remove(workspaceId: WorkspaceId, id: string): Promise<void> {
    const row = await this.webhooks.remove(workspaceId, id);
    if (row === null) throw notFound(id);
    await this.audit.record('webhook.deleted', {
      targetType: 'webhook',
      targetId: id,
      metadata: { workspaceId, name: row.name, host: row.host },
    });
  }

  async test(workspaceId: WorkspaceId, id: string): Promise<WebhookTest> {
    const row = await this.webhooks.find(workspaceId, id);
    if (row === null) throw notFound(id);
    const workspaceName = await this.webhooks.workspaceName(workspaceId);
    if (workspaceName === null) throw new WorkspaceNotFoundError(workspaceId);
    return this.courier.send(
      row,
      {
        event: 'webhook.test',
        occurredAt: new Date().toISOString(),
        workspace: { id: workspaceId, name: workspaceName },
        board: { id: '', title: '' },
      },
      randomUUID(),
    );
  }

  async boardRested(boardId: string, countChangedCards: () => Promise<number>): Promise<void> {
    await this.tell(boardId, 'board.updated', async (place) => {
      const changedCards = await countChangedCards();
      return changedCards === 0 ? [] : [{ ...place, event: 'board.updated', changedCards }];
    });
  }

  async commentCreated(input: {
    boardId: string;
    cardId: string;
    commentId: string;
    author: { id: string; name: string };
    text: string;
  }): Promise<void> {
    await this.tell(input.boardId, 'comment.created', (place) =>
      Promise.resolve([
        {
          ...place,
          event: 'comment.created',
          cardId: input.cardId,
          comment: {
            id: input.commentId,
            author: input.author,
            text: input.text.trim().slice(0, MAX_COMMENT_LENGTH),
          },
        },
      ]),
    );
  }

  async mentioned(input: {
    boardId: string;
    cardId: string;
    source: 'note' | 'comment';
    commentId: string | null;
    userIds: readonly string[];
    byId: string | null;
    excerpt: string;
  }): Promise<void> {
    if (input.userIds.length === 0) return;
    await this.tell(input.boardId, 'mention.created', async (place) => {
      const names = await this.webhooks.namesOf([
        ...input.userIds,
        ...(input.byId === null ? [] : [input.byId]),
      ]);
      const by =
        input.byId === null ? null : { id: input.byId, name: names.get(input.byId) ?? 'Someone' };
      return input.userIds.flatMap((id) => {
        const name = names.get(id);
        if (name === undefined) return [];
        return [
          {
            ...place,
            event: 'mention.created' as const,
            cardId: input.cardId,
            source: input.source,
            commentId: input.commentId,
            mentioned: { id, name },
            by,
            excerpt: input.excerpt,
          },
        ];
      });
    });
  }

  private async tell(
    boardId: string,
    event: WebhookEvent,
    buildNews: (place: BoardPlace & { occurredAt: string }) => Promise<WebhookNews[]>,
  ): Promise<void> {
    try {
      const listening = await this.webhooks.listening(boardId, event);
      if (listening === null) return;
      const news = await buildNews({ ...listening.place, occurredAt: new Date().toISOString() });
      for (const each of news) await this.courier.enqueue(listening.webhookIds, each);
    } catch (error) {
      this.logger.warn(
        `Could not tell the webhooks of ${event} on board ${boardId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
