import { z } from 'zod';
import { isoDateTimeSchema } from './primitives.js';

/** A write key may do everything its owner may. */
export const API_KEY_SCOPES = ['read', 'write'] as const;
export const apiKeyScopeSchema = z.enum(API_KEY_SCOPES);
export type ApiKeyScope = z.infer<typeof apiKeyScopeSchema>;

export const API_KEY_PREFIX = 'mnk_';

/** Per person. */
export const API_KEYS_MAX = 20;

export const apiKeySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  scope: apiKeyScopeSchema,
  // The key's first characters: enough to tell it apart, never to use it.
  start: z.string(),
  lastUsedAt: isoDateTimeSchema.nullable(),
  createdAt: isoDateTimeSchema,
});
export type ApiKey = z.infer<typeof apiKeySchema>;

export const apiKeyCreateSchema = z.object({
  name: z.string().trim().min(1).max(80),
  scope: apiKeyScopeSchema,
});
export type ApiKeyCreate = z.infer<typeof apiKeyCreateSchema>;

/** The only response that carries the secret. */
export const apiKeyCreatedSchema = apiKeySchema.extend({
  secret: z.string().startsWith(API_KEY_PREFIX),
});
export type ApiKeyCreated = z.infer<typeof apiKeyCreatedSchema>;
