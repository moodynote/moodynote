import type { UserId } from '@moodynote/shared-types';
import { Inject, Injectable } from '@nestjs/common';
import type Redis from 'ioredis';
import { createHash, randomBytes } from 'node:crypto';
import { REDIS } from '../../redis/redis.module';

const TICKET_TTL_SECONDS = 60;

// 32 random bytes as base64url, without padding.
const TICKET_PATTERN = /^[A-Za-z0-9_-]{43}$/;

// Stored by hash, so what Redis holds cannot open a download.
const redisKeyOf = (ticket: string): string =>
  `account-export:${createHash('sha256').update(ticket).digest('hex')}`;

@Injectable()
export class ExportTickets {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  async issue(userId: UserId): Promise<string> {
    const ticket = randomBytes(32).toString('base64url');
    await this.redis.set(redisKeyOf(ticket), userId, 'EX', TICKET_TTL_SECONDS);
    return ticket;
  }

  // Null for a ticket used, expired or never issued.
  async take(ticket: string): Promise<UserId | null> {
    if (!TICKET_PATTERN.test(ticket)) return null;
    return (await this.redis.getdel(redisKeyOf(ticket))) as UserId | null;
  }
}
