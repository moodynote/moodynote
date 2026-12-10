import { baseEnvFields, envPort, envSecretKey, parseEnvWith } from '@moodynote/shared-types';
import { z } from 'zod';

// No database, Redis or storage settings: documents and access checks go through the API.
export const envSchema = z.object({
  ...baseEnvFields,
  REALTIME_PORT: envPort.default(3001),
  // The API's internal port, the only one that serves the internal document routes.
  API_INTERNAL_URL: z.url().default('http://api:3003'),
  // Must match the API's: it signs the service token for the internal routes.
  JWT_SECRET: envSecretKey,
});

export type Env = z.infer<typeof envSchema>;

export const parseEnv = (source: NodeJS.ProcessEnv): Env => parseEnvWith(envSchema, source);
