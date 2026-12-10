import type { NotificationKind } from '@moodynote/shared-types';
import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ENV } from '../../config/config.module';
import type { Env } from '../../config/env';
import type { NotificationRow } from '../../database/schema';
import { MailService, type Sender } from '../mail/mail.service';
import { notificationEmail } from './notification-email';
import { NotificationRepository } from './notification.repository';
import { NotificationService } from './notification.service';

const ROUND_INTERVAL_MS = 60_000;

export const IMMEDIATE_DELAY_MS = 5 * 60_000;

export const DIGEST_LOCAL_HOUR = 8;

const MAX_EMAIL_WAIT_MS = 7 * 24 * 60 * 60_000;

export const localTime = (at: Date, timeZone: string | null): { date: string; hour: number } => {
  const formatInZone = (zone: string) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(at);
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = formatInZone(timeZone ?? 'UTC');
  } catch {
    parts = formatInZone('UTC');
  }
  const partValue = (type: string) => parts.find((each) => each.type === type)?.value ?? '';
  return {
    date: `${partValue('year')}-${partValue('month')}-${partValue('day')}`,
    hour: Number(partValue('hour')),
  };
};

@Injectable()
export class NotificationEmailer implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(NotificationEmailer.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly notifications: NotificationRepository,
    private readonly notificationService: NotificationService,
    private readonly mail: MailService,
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

  async round(now = new Date()): Promise<void> {
    try {
      await this.notifications.tryRunExclusively(async () => {
        await this.notifications.letGoUnsent(new Date(now.getTime() - MAX_EMAIL_WAIT_MS), now);
        const sender = await this.mail.sender();
        if (sender === null) return;
        await this.sendImmediate(sender, now);
        await this.sendDigests(sender, now);
      });
    } catch (error) {
      this.logger.warn(`A round of email failed: ${String(error)}`);
    }
  }

  private async sendImmediate(sender: Sender, now: Date): Promise<void> {
    const due = await this.notifications.unsentImmediate(
      new Date(now.getTime() - IMMEDIATE_DELAY_MS),
    );
    const recipients = new Map<string, { email: string; kinds: Set<NotificationKind> }>();
    for (const row of due) {
      const recipient = recipients.get(row.userId) ?? { email: row.email, kinds: new Set() };
      recipient.kinds.add(row.type);
      recipients.set(row.userId, recipient);
    }
    for (const [userId, recipient] of recipients) {
      const rows = await this.notifications.unsentOf(userId, [...recipient.kinds]);
      await this.deliver(sender, recipient.email, rows, now, false);
    }
  }

  private async sendDigests(sender: Sender, now: Date): Promise<void> {
    for (const reader of await this.notifications.digestReaders()) {
      const localNow = localTime(now, reader.timeZone);
      if (localNow.hour < DIGEST_LOCAL_HOUR) continue;
      if (
        reader.digestSentAt !== null &&
        localTime(reader.digestSentAt, reader.timeZone).date === localNow.date
      ) {
        continue;
      }
      const rows = await this.notifications.unsentOf(reader.userId, reader.kinds);
      if (await this.deliver(sender, reader.email, rows, now, true)) {
        await this.notifications.markDigestSent(reader.userId, now);
      }
    }
  }

  private async deliver(
    sender: Sender,
    to: string,
    rows: readonly NotificationRow[],
    now: Date,
    isDigest: boolean,
  ): Promise<boolean> {
    const unread = rows.filter((row) => row.readAt === null);
    if (unread.length > 0) {
      const described = await this.notificationService.describe(unread);
      if (described.length > 0) {
        try {
          await sender.send({
            to,
            ...notificationEmail(described, { publicUrl: this.env.PUBLIC_URL, isDigest }),
          });
        } catch (error) {
          this.logger.warn(`An email of notifications did not go: ${String(error)}`);
          return false;
        }
      }
    }
    await this.notifications.markEmailed(
      rows.map((row) => row.id),
      now,
    );
    return true;
  }
}
