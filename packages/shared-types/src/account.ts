import { z } from 'zod';

export const FORMER_MEMBER_NAME = 'Former member';

/** Frees the real address to be registered again. */
export const formerMemberEmail = (userId: string): string => `former-${userId}@deleted.invalid`;

/** An account with no password confirms with its email address instead. */
export const accountDeletionSchema = z.union([
  z.object({ password: z.string().min(1).max(256) }),
  z.object({ email: z.string().trim().min(1).max(320) }),
]);
export type AccountDeletion = z.infer<typeof accountDeletionSchema>;

/** Applies whatever the trash keeps: the GDPR allows one month to act on an erasure request. */
export const ACCOUNT_DELETION_MAX_DAYS = 30;

/** Single use, valid for one minute. */
export const accountExportTicketSchema = z.object({
  address: z.string().regex(/^\/api\/auth\/export\/[A-Za-z0-9_-]{43}$/),
});
export type AccountExportTicket = z.infer<typeof accountExportTicketSchema>;
