import { Inject, Injectable } from '@nestjs/common';
import type Redis from 'ioredis';
import { REDIS } from '../../redis/redis.module';
import type { RateLimitRule } from './rate-limit.decorator';

export type RateLimitVerdict = {
  isAllowed: boolean;
  retryAfterSeconds: number;
};

const keyFor = (bucket: string): string => `rl:${bucket}`;

@Injectable()
export class RateLimitService {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  // SET NX before INCR, so a crash between the two cannot leave a counter that never expires.
  async hit(bucket: string, rule: RateLimitRule): Promise<RateLimitVerdict> {
    const key = keyFor(bucket);

    await this.redis.set(key, 0, 'EX', rule.windowSeconds, 'NX');
    const count = await this.redis.incr(key);

    return this.buildVerdict(key, count, rule);
  }

  async peek(bucket: string, rule: RateLimitRule): Promise<RateLimitVerdict> {
    const key = keyFor(bucket);
    const count = Number(await this.redis.get(key));

    return this.buildVerdict(key, Number.isFinite(count) ? count + 1 : 1, rule);
  }

  async penalise(bucket: string, rule: RateLimitRule): Promise<void> {
    const key = keyFor(bucket);

    await this.redis.set(key, 0, 'EX', rule.windowSeconds, 'NX');
    await this.redis.incr(key);
  }

  async forgive(bucket: string): Promise<void> {
    await this.redis.del(keyFor(bucket));
  }

  private async buildVerdict(
    key: string,
    count: number,
    rule: RateLimitRule,
  ): Promise<RateLimitVerdict> {
    if (count <= rule.limit) return { isAllowed: true, retryAfterSeconds: 0 };

    const ttl = await this.redis.ttl(key);
    return { isAllowed: false, retryAfterSeconds: ttl > 0 ? ttl : rule.windowSeconds };
  }
}
