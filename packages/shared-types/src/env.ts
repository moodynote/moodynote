import { z } from 'zod';

export const envBoolean = z
  .union([z.boolean(), z.string()])
  .transform((value) =>
    typeof value === 'boolean' ? value : ['1', 'true', 'yes', 'on'].includes(value.toLowerCase()),
  );

export const envSecretKey = z
  .string()
  .min(32, 'must be at least 32 characters - generate one with `openssl rand -base64 48`');

export const envPort = z.coerce.number().int().min(1).max(65535);

export const envNodeEnv = z.enum(['development', 'test', 'production']).default('development');

export const envLogLevel = z
  .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace'])
  .default('info');

/** Set at image build time. */
export const envAppVersion = z.string().default('dev');

const canBeDecoded = (credentials: string): boolean => {
  try {
    decodeURIComponent(credentials);
    return true;
  } catch {
    return false;
  }
};

const isReadableDatabaseUrl = (value: string): boolean => {
  // An address with several hosts is the driver's own to read.
  if (value.includes(',')) return true;
  if (!z.url().safeParse(value).success) return false;

  const [, authority = '', afterHost = ''] = /^[^:]+:\/\/([^/?#]*)(.*)$/.exec(value) ?? [];
  const credentialsEnd = authority.lastIndexOf('@');
  // A password cut short by "/", "?" or "#" leaves its end, and the "@", after the host.
  if (credentialsEnd === -1) return !afterHost.includes('@');
  return canBeDecoded(authority.slice(0, credentialsEnd));
};

export const envDatabaseUrl = z
  .string()
  .min(1)
  .startsWith('postgres', { abort: true })
  .refine(
    isReadableDatabaseUrl,
    'is not a readable address - a "/", "?", "#" or "%" in its password breaks it: use letters and digits, or percent-encode them',
  );

export const envRedisUrl = z.string().min(1).startsWith('redis');

export const baseEnvFields = {
  NODE_ENV: envNodeEnv,
  LOG_LEVEL: envLogLevel,
  APP_VERSION: envAppVersion,
} as const;

/** No browser-facing endpoint on purpose: bytes reach the browser only through the API. */
export const storageEnvFields = {
  S3_ENDPOINT: z.url(),
  S3_REGION: z.string().default('us-east-1'),
  S3_BUCKET: z.string().min(1),
  S3_ACCESS_KEY: z.string().min(1),
  S3_SECRET_KEY: z.string().min(1),
} as const;

export class EnvValidationError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    super(
      `Invalid environment configuration:\n${issues.map((issue) => `  - ${issue}`).join('\n')}`,
    );
    this.name = 'EnvValidationError';
    this.issues = issues;
  }
}

export const parseEnvWith = <T extends z.ZodType>(schema: T, source: unknown): z.infer<T> => {
  const result = schema.safeParse(source);
  if (result.success) return result.data;

  throw new EnvValidationError(
    result.error.issues.map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`),
  );
};
