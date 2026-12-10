import {
  baseEnvFields,
  envBoolean,
  envDatabaseUrl,
  envPort,
  envRedisUrl,
  envSecretKey,
  parseEnvWith,
  storageEnvFields,
} from '@moodynote/shared-types';
import { z } from 'zod';

export const envSchema = z.object({
  ...baseEnvFields,
  ...storageEnvFields,

  API_PORT: envPort.default(3000),
  API_INTERNAL_PORT: envPort.default(3003),
  PUBLIC_URL: z.url(),
  WEB_ROOT: z.string().min(1).optional(),

  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(1),
  // A client can send this header itself, so only an edge every request passes through may set it.
  CLIENT_IP_HEADER: z
    .string()
    .regex(/^[A-Za-z0-9-]*$/)
    .optional()
    // Docker Compose passes an unset variable on as an empty string.
    .transform((value) => (value === '' ? undefined : value)),

  DATABASE_URL: envDatabaseUrl,
  REDIS_URL: envRedisUrl,
  AUTO_MIGRATE_ENABLED: envBoolean.default(true),

  JWT_SECRET: envSecretKey,
  REALTIME_INTERNAL_URL: z.url().default('http://realtime:3001'),
  MOODYNOTE_SECRET_KEY: envSecretKey,

  DEV_CORS_ORIGIN: z.string().optional(),

  API_DOCS_ENABLED: envBoolean.optional(),
});

export type Env = z.infer<typeof envSchema>;

export const parseEnv = (source: NodeJS.ProcessEnv): Env => parseEnvWith(envSchema, source);

export { EnvValidationError } from '@moodynote/shared-types';
