import { z } from 'zod';
import { MAX_IMAGE_BYTES } from './asset.js';
import { paletteNameSchema } from './palette.js';
import { isoDateTimeSchema, userIdSchema } from './primitives.js';
import { globalRoleSchema } from './roles.js';

export const PASSWORD_MIN_LENGTH = 12;

export const passwordSchema = z.string().min(PASSWORD_MIN_LENGTH).max(256);

export const emailSchema = z.email().max(320).toLowerCase();

export const displayNameSchema = z.string().min(1).max(100);

export const personalNameSchema = z.string().min(1).max(80).nullable();

export const loginRequestSchema = z.object({
  email: emailSchema,
  password: z.string().min(1),
});
export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const registerRequestSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  displayName: displayNameSchema,
  firstName: personalNameSchema.default(null),
  lastName: personalNameSchema.default(null),
});
export type RegisterRequest = z.infer<typeof registerRequestSchema>;

export const bootstrapRequestSchema = registerRequestSchema.extend({
  instanceName: z.string().min(1).max(80),
});
export type BootstrapRequest = z.infer<typeof bootstrapRequestSchema>;

/** Ordered by hue. Accounts store the name, so a hex can be retuned here alone. */
export const HAND_COLORS = [
  { name: 'red', hex: '#c8402f' },
  { name: 'maroon', hex: '#7b2431' },
  { name: 'orange', hex: '#b3701a' },
  { name: 'bronze', hex: '#615201' },
  { name: 'green', hex: '#3d8a44' },
  { name: 'sky', hex: '#16a4b5' },
  { name: 'blue', hex: '#2c6bc4' },
  { name: 'indigo', hex: '#423e7b' },
  { name: 'purple', hex: '#7549c9' },
  { name: 'lavender', hex: '#a183bd' },
  { name: 'plum', hex: '#741174' },
  { name: 'pink', hex: '#c14189' },
] as const;
export const HAND_COLOR_NAMES = HAND_COLORS.map((color) => color.name);
export const handColorNameSchema = z.enum(HAND_COLOR_NAMES);
export type HandColorName = z.infer<typeof handColorNameSchema>;

export const leastWornHandColor = (
  accountsPerColor: ReadonlyMap<string, number>,
): HandColorName => {
  let least: HandColorName = HAND_COLORS[0].name;
  for (const name of HAND_COLOR_NAMES) {
    if ((accountsPerColor.get(name) ?? 0) < (accountsPerColor.get(least) ?? 0)) least = name;
  }
  return least;
};

export const currentUserSchema = z.object({
  id: userIdSchema,
  email: emailSchema,
  displayName: z.string(),
  firstName: personalNameSchema,
  lastName: personalNameSchema,
  avatarUrl: z.string().startsWith('/').nullable(),
  // Null for a colour no longer offered; the board then derives one from the id.
  handColor: handColorNameSchema.nullable().catch(null),
  // Null means the default palette.
  palette: paletteNameSchema.nullable().catch(null),
  globalRole: globalRoleSchema,
  hasPassword: z.boolean(),
  welcomed: z.boolean().catch(true),
  practiced: z.boolean().catch(true),
  createdAt: isoDateTimeSchema,
});
export type CurrentUser = z.infer<typeof currentUserSchema>;

export const welcomeSchema = z.object({
  displayName: displayNameSchema,
  handColor: handColorNameSchema,
});
export type Welcome = z.infer<typeof welcomeSchema>;

/** Email is left out on purpose: it is the recovery address and the key OIDC links against. */
export const profileUpdateSchema = z
  .object({
    displayName: displayNameSchema,
    firstName: personalNameSchema,
    lastName: personalNameSchema,
    handColor: handColorNameSchema,
    // Null restores the default.
    palette: paletteNameSchema.nullable(),
  })
  .partial();
export type ProfileUpdate = z.infer<typeof profileUpdateSchema>;

export const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: passwordSchema,
});
export type PasswordChange = z.infer<typeof passwordChangeSchema>;

export const sessionResponseSchema = z.object({
  accessToken: z.string(),
  expiresInSeconds: z.number().int().positive(),
  user: currentUserSchema,
  // Absent on the web, which gets it as an HttpOnly cookie out of reach of JavaScript.
  refreshToken: z.string().optional(),
});
export type SessionResponse = z.infer<typeof sessionResponseSchema>;

export const authCapabilitiesSchema = z.object({
  instanceName: z.string(),
  registrationEnabled: z.boolean(),
  oidcEnabled: z.boolean(),
  oidcProviderName: z.string().nullable(),
  requiresBootstrap: z.boolean(),
  imageLimitBytes: z.number().int().positive().default(MAX_IMAGE_BYTES),
});
export type AuthCapabilities = z.infer<typeof authCapabilitiesSchema>;
