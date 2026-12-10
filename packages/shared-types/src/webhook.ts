import { z } from 'zod';
import { isoDateTimeSchema } from './primitives.js';

export const WEBHOOK_EVENTS = ['board.updated', 'comment.created', 'mention.created'] as const;
export const webhookEventSchema = z.enum(WEBHOOK_EVENTS);
export type WebhookEvent = z.infer<typeof webhookEventSchema>;

/** Only json events are signed; discord and slack get a message ready to post. */
export const WEBHOOK_FORMATS = ['json', 'discord', 'slack'] as const;
export const webhookFormatSchema = z.enum(WEBHOOK_FORMATS);
export type WebhookFormat = z.infer<typeof webhookFormatSchema>;

/** Failing means it paused itself after deliveries failed in a row. */
export const WEBHOOK_STATES = ['active', 'paused', 'failing'] as const;
export type WebhookState = (typeof WEBHOOK_STATES)[number];

export const WEBHOOK_FAILURES_BEFORE_PAUSE = 5;

/** Per workspace. */
export const WEBHOOKS_MAX = 20;

export const webhookSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  // Host only: the full URL is itself a credential.
  host: z.string(),
  format: webhookFormatSchema,
  events: z.array(webhookEventSchema),
  state: z.enum(WEBHOOK_STATES),
  lastError: z.string().nullable(),
  lastDeliveredAt: isoDateTimeSchema.nullable(),
  createdAt: isoDateTimeSchema,
});
export type Webhook = z.infer<typeof webhookSchema>;

export const webhookCreateSchema = z.object({
  name: z.string().trim().min(1).max(80),
  url: z.url({ protocol: /^https?$/ }).max(2048),
  format: webhookFormatSchema,
  events: z.array(webhookEventSchema).min(1),
});
export type WebhookCreate = z.infer<typeof webhookCreateSchema>;

/** The only response with the signing secret, which is null unless the format is json. */
export const webhookCreatedSchema = webhookSchema.extend({ secret: z.string().nullable() });
export type WebhookCreated = z.infer<typeof webhookCreatedSchema>;

export const webhookUpdateSchema = z
  .object({
    events: z.array(webhookEventSchema).min(1),
    paused: z.boolean(),
  })
  .partial();
export type WebhookUpdate = z.infer<typeof webhookUpdateSchema>;

export const webhookTestSchema = z.object({ delivered: z.boolean(), detail: z.string() });
export type WebhookTest = z.infer<typeof webhookTestSchema>;
