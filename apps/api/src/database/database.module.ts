import { Global, Inject, Module, type OnApplicationShutdown } from '@nestjs/common';
import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres, { type Sql } from 'postgres';
import { ENV } from '../config/config.module';
import type { Env } from '../config/env';
import * as schema from './schema';

export const DATABASE = 'DATABASE';
export const DATABASE_CLIENT = 'DATABASE_CLIENT';

export type Database = PostgresJsDatabase<typeof schema>;

export type Executor = Pick<Database, 'select' | 'insert' | 'update' | 'delete'>;

@Global()
@Module({
  providers: [
    {
      provide: DATABASE_CLIENT,
      inject: [ENV],
      useFactory: (env: Env): Sql =>
        postgres(env.DATABASE_URL, {
          max: 10,
          // postgres.js prints every NOTICE to the console unless this is set.
          onnotice: () => undefined,
        }),
    },
    {
      provide: DATABASE,
      inject: [DATABASE_CLIENT],
      useFactory: (client: Sql): Database => drizzle(client, { schema }),
    },
  ],
  exports: [DATABASE, DATABASE_CLIENT],
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(@Inject(DATABASE_CLIENT) private readonly client: Sql) {}

  async onApplicationShutdown(): Promise<void> {
    await this.client.end({ timeout: 5 });
  }
}
