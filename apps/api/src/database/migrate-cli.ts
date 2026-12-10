import { join } from 'node:path';
import { parseEnv } from '../config/env';
import { runMigrations } from './migrate';
import { reconcileWorkspaceRoots } from './reconcile';

const main = async (): Promise<void> => {
  const env = parseEnv(process.env);
  const result = await runMigrations(env.DATABASE_URL, join(__dirname, 'migrations'));
  process.stdout.write(`migrations applied in ${result.durationMs}ms\n`);

  const repairedWorkspaceCount = await reconcileWorkspaceRoots(env.DATABASE_URL);
  process.stdout.write(`root board created for ${repairedWorkspaceCount} workspace(s)\n`);
};

void main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
});
