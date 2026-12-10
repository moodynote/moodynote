import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';

// Must never change: a replica of an older release locks on the same number.
const MIGRATION_LOCK_ID = 4820113;

export type MigrationResult = {
  applied: boolean;
  durationMs: number;
};

export const runMigrations = async (
  databaseUrl: string,
  migrationsFolder: string,
): Promise<MigrationResult> => {
  const startedAt = Date.now();
  // A Postgres advisory lock belongs to a session, so lock and unlock need the same connection.
  const client = postgres(databaseUrl, { max: 1, onnotice: () => undefined });
  const db = drizzle(client);

  try {
    await db.execute(sql`select pg_advisory_lock(${MIGRATION_LOCK_ID})`);
    try {
      await migrate(db, { migrationsFolder });
    } finally {
      await db.execute(sql`select pg_advisory_unlock(${MIGRATION_LOCK_ID})`);
    }
    return { applied: true, durationMs: Date.now() - startedAt };
  } finally {
    await client.end({ timeout: 5 });
  }
};
