import { z } from 'zod';

/** Never carries the client secret, only whether one is stored. */
export const oidcSettingsSchema = z.object({
  enabled: z.boolean(),
  providerName: z.string(),
  issuerUrl: z.string(),
  clientId: z.string(),
  hasClientSecret: z.boolean(),
});
export type OidcSettings = z.infer<typeof oidcSettingsSchema>;

export const oidcSettingsResponseSchema = z.object({
  settings: oidcSettingsSchema.nullable(),
  redirectUrl: z.string(),
});
export type OidcSettingsResponse = z.infer<typeof oidcSettingsResponseSchema>;

export const oidcSettingsUpdateSchema = z.object({
  enabled: z.boolean(),
  providerName: z.string().trim().min(1).max(40),
  issuerUrl: z.url({ protocol: /^https?$/ }).max(2048),
  clientId: z.string().trim().min(1).max(512),
  // Absent keeps the stored secret; required the first time.
  clientSecret: z.string().min(1).max(2048).optional(),
});
export type OidcSettingsUpdate = z.infer<typeof oidcSettingsUpdateSchema>;

export const oidcCheckRequestSchema = z.object({
  issuerUrl: z.url({ protocol: /^https?$/ }).max(2048),
});
export type OidcCheckRequest = z.infer<typeof oidcCheckRequestSchema>;

export const oidcCheckSchema = z.object({ found: z.boolean(), detail: z.string() });
export type OidcCheck = z.infer<typeof oidcCheckSchema>;

/** Passed to the sign-in page in its address when a provider sign-in ends without a session. */
export const OIDC_REFUSALS = [
  'unavailable',
  'expired',
  'cancelled',
  'unverified',
  'no_email',
  'inactive',
] as const;
export type OidcRefusal = (typeof OIDC_REFUSALS)[number];
