import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type Redis from 'ioredis';
import { DATABASE, type Database } from '../database/database.module';
import { REDIS } from '../redis/redis.module';

export type DependencyStatus = {
  status: 'up' | 'down';
  latencyMs: number;
  error?: string;
};

export type ReadinessReport = {
  status: 'ok' | 'degraded';
  dependencies: {
    database: DependencyStatus;
    redis: DependencyStatus;
  };
};

@Injectable()
export class HealthService {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async checkReadiness(): Promise<ReadinessReport> {
    const [database, redis] = await Promise.all([this.checkDatabase(), this.checkRedis()]);

    return {
      status: database.status === 'up' && redis.status === 'up' ? 'ok' : 'degraded',
      dependencies: { database, redis },
    };
  }

  private async checkDatabase(): Promise<DependencyStatus> {
    return this.measure(async () => {
      await this.db.execute(sql`select 1`);
    });
  }

  private async checkRedis(): Promise<DependencyStatus> {
    return this.measure(async () => {
      await this.redis.ping();
    });
  }

  private async measure(probe: () => Promise<void>): Promise<DependencyStatus> {
    const startedAt = Date.now();
    try {
      await probe();
      return { status: 'up', latencyMs: Date.now() - startedAt };
    } catch (error) {
      return {
        status: 'down',
        latencyMs: Date.now() - startedAt,
        // The message only: a connection error can carry the full DSN, password included.
        error: error instanceof Error ? error.message : 'unknown error',
      };
    }
  }
}
