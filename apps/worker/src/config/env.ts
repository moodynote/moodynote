import {
  baseEnvFields,
  envDatabaseUrl,
  envPort,
  envRedisUrl,
  parseEnvWith,
  storageEnvFields,
} from '@moodynote/shared-types';
import { z } from 'zod';

// No JWT_SECRET or PUBLIC_URL: the worker issues no tokens and serves no browser.
export const envSchema = z.object({
  ...baseEnvFields,
  ...storageEnvFields,
  WORKER_PORT: envPort.default(3002),
  DATABASE_URL: envDatabaseUrl,
  REDIS_URL: envRedisUrl,
});

export type Env = z.infer<typeof envSchema>;

export const parseEnv = (source: NodeJS.ProcessEnv): Env => parseEnvWith(envSchema, source);
