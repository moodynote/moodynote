import type { WebhookTest } from '@moodynote/shared-types';
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import type Redis from 'ioredis';
import { randomUUID } from 'node:crypto';
import { openSecret } from '../../common/crypto/secret-box';
import { isPublicAddress } from '../../common/outbound/address-policy';
import { postResource } from '../../common/outbound/outbound-fetch';
import { ENV } from '../../config/config.module';
import type { Env } from '../../config/env';
import type { WebhookRow } from '../../database/schema';
import { REDIS } from '../../redis/redis.module';
import { messageOf, signatureOf, type WebhookNews } from './webhook-message';
import { WebhookRepository } from './webhook.repository';

// A sorted set of deliveries, each scored by its due time in milliseconds.
export const WEBHOOK_QUEUE_KEY = 'webhooks:deliveries';

const RETRY_DELAYS_MINUTES = [1, 3, 6, 10, 20];
const MINUTE_MS = 60_000;

const ROUND_INTERVAL_MS = 5_000;
const DELIVERIES_PER_ROUND = 10;

const RESPONSE_TIMEOUT_MS = 10_000;

type Delivery = { id: string; webhookId: string; news: WebhookNews; attempt: number };

const parseDelivery = (member: string): Delivery | null => {
  try {
    return JSON.parse(member) as Delivery;
  } catch {
    return null;
  }
};

@Injectable()
export class WebhookCourier implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(WebhookCourier.name);
  private timer: NodeJS.Timeout | null = null;
  private isSending = false;

  allow: (address: string) => boolean = isPublicAddress;

  constructor(
    private readonly webhooks: WebhookRepository,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(ENV) private readonly env: Env,
  ) {}

  onApplicationBootstrap(): void {
    if (this.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.round(), ROUND_INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer !== null) clearInterval(this.timer);
  }

  async enqueue(webhookIds: readonly string[], news: WebhookNews): Promise<void> {
    if (webhookIds.length === 0) return;
    const now = Date.now();
    const batch = this.redis.multi();
    for (const webhookId of webhookIds) {
      const delivery: Delivery = { id: randomUUID(), webhookId, news, attempt: 0 };
      batch.zadd(WEBHOOK_QUEUE_KEY, now, JSON.stringify(delivery));
    }
    await batch.exec();
  }

  async round(now = Date.now()): Promise<void> {
    if (this.isSending) return;
    this.isSending = true;
    try {
      const due = await this.redis.zrangebyscore(
        WEBHOOK_QUEUE_KEY,
        '-inf',
        now,
        'LIMIT',
        0,
        DELIVERIES_PER_ROUND,
      );
      const claimed: string[] = [];
      for (const member of due) {
        if ((await this.redis.zrem(WEBHOOK_QUEUE_KEY, member)) === 1) claimed.push(member);
      }
      await Promise.all(claimed.map((member) => this.deliver(member, now)));
    } catch (error) {
      this.logger.warn(
        `A round of webhooks failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      this.isSending = false;
    }
  }

  async send(webhook: WebhookRow, news: WebhookNews, deliveryId: string): Promise<WebhookTest> {
    const secretKey = this.env.MOODYNOTE_SECRET_KEY;
    const url = openSecret(secretKey, webhook.urlSealed);
    const secret =
      webhook.secretSealed === null ? null : openSecret(secretKey, webhook.secretSealed);
    if (url === null || (webhook.secretSealed !== null && secret === null)) {
      return { delivered: false, detail: 'Sealed under another secret key: make it again' };
    }

    const body = Buffer.from(
      JSON.stringify(
        messageOf(webhook.format, news, { publicUrl: this.env.PUBLIC_URL, deliveryId }),
      ),
    );
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (webhook.format === 'json') {
      headers['x-moodynote-event'] = news.event;
      headers['x-moodynote-delivery'] = deliveryId;
      if (secret !== null) headers['x-moodynote-signature'] = signatureOf(secret, body);
    }

    try {
      const answer = await postResource(
        new URL(url),
        { headers, body },
        RESPONSE_TIMEOUT_MS,
        this.allow,
      );
      const statusDetail = `Answered ${String(answer.status)}`;
      if (answer.status >= 200 && answer.status < 300)
        return { delivered: true, detail: statusDetail };
      return {
        delivered: false,
        detail: answer.excerpt === '' ? statusDetail : `${statusDetail}: ${answer.excerpt}`,
      };
    } catch (error) {
      return { delivered: false, detail: error instanceof Error ? error.message : String(error) };
    }
  }

  private async deliver(member: string, now: number): Promise<void> {
    const delivery = parseDelivery(member);
    if (delivery === null) return;
    const webhook = await this.webhooks.findById(delivery.webhookId);
    if (webhook?.state !== 'active') return;

    const outcome = await this.send(webhook, delivery.news, delivery.id);
    if (outcome.delivered) {
      await this.webhooks.markDelivered(webhook.id, new Date(now));
      return;
    }

    const retryDelayMinutes = RETRY_DELAYS_MINUTES[delivery.attempt];
    if (retryDelayMinutes === undefined) {
      await this.webhooks.markEventLost(webhook.id, outcome.detail);
      return;
    }
    await this.webhooks.markTryFailed(webhook.id, outcome.detail);
    await this.redis.zadd(
      WEBHOOK_QUEUE_KEY,
      now + retryDelayMinutes * MINUTE_MS,
      JSON.stringify({ ...delivery, attempt: delivery.attempt + 1 }),
    );
  }
}
