import { z } from 'zod';
import { emailSchema } from './auth.js';
import { notificationKindSchema } from './notification.js';

/** Immediate waits a few minutes and skips what was seen in the bell; digest comes each morning. */
export const EMAIL_MODES = ['immediate', 'digest', 'off'] as const;
export const emailModeSchema = z.enum(EMAIL_MODES);
export type EmailMode = z.infer<typeof emailModeSchema>;

export const notificationPreferenceSchema = z.object({
  kind: notificationKindSchema,
  email: emailModeSchema,
});
export type NotificationPreference = z.infer<typeof notificationPreferenceSchema>;

/** An IANA time zone name, such as Europe/Rome. */
export const timeZoneSchema = z
  .string()
  .min(1)
  .max(64)
  .refine((zone) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: zone });
      return true;
    } catch {
      return false;
    }
  }, 'Not a time zone');

export const notificationPreferencesSchema = z.object({
  items: z.array(notificationPreferenceSchema),
  // Sets when the digest arrives; null until first saved.
  timeZone: z.string().nullable(),
  emailAvailable: z.boolean(),
});
export type NotificationPreferences = z.infer<typeof notificationPreferencesSchema>;

export const notificationPreferencesUpdateSchema = z.object({
  items: z.array(notificationPreferenceSchema).min(1).max(10),
  timeZone: timeZoneSchema,
});
export type NotificationPreferencesUpdate = z.infer<typeof notificationPreferencesUpdateSchema>;

/** Never carries the password, only whether one is stored. */
export const smtpSettingsSchema = z.object({
  host: z.string(),
  port: z.number().int(),
  // Implicit TLS, usually port 465; false uses STARTTLS when the server offers it.
  secure: z.boolean(),
  username: z.string().nullable(),
  hasPassword: z.boolean(),
  fromAddress: z.string(),
});
export type SmtpSettings = z.infer<typeof smtpSettingsSchema>;

/** Null settings when no mail server is set up. */
export const smtpSettingsResponseSchema = z.object({ settings: smtpSettingsSchema.nullable() });
export type SmtpSettingsResponse = z.infer<typeof smtpSettingsResponseSchema>;

export const smtpSettingsUpdateSchema = z.object({
  host: z.string().trim().min(1).max(253),
  port: z.number().int().min(1).max(65_535),
  secure: z.boolean(),
  username: z.string().trim().max(320).nullable(),
  // Absent keeps the stored one; null removes it.
  password: z.string().max(1024).nullable().optional(),
  fromAddress: emailSchema,
});
export type SmtpSettingsUpdate = z.infer<typeof smtpSettingsUpdateSchema>;

/** sentTo on success; error holds the server's answer on failure. */
export const smtpTestResultSchema = z.object({
  sentTo: z.string().nullable(),
  error: z.string().nullable(),
});
export type SmtpTestResult = z.infer<typeof smtpTestResultSchema>;
