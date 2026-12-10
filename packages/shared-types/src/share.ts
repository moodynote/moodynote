import { z } from 'zod';
import { boardIdSchema, isoDateTimeSchema, shareLinkIdSchema, userIdSchema } from './primitives.js';

/** 32 random bytes in base64url. */
export const shareTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{43}$/);

export const sharePath = (token: string): string => `/s/${token}`;

export const shareTokenOf = (pathname: string): string | null => {
  const match = /^\/s\/([^/]+)\/?$/.exec(pathname);
  const token = match?.[1];
  return token !== undefined && shareTokenSchema.safeParse(token).success ? token : null;
};

export const shareLinkSchema = z.object({
  id: shareLinkIdSchema,
  boardId: boardIdSchema,
  token: shareTokenSchema,
  hasPassword: z.boolean(),
  expiresAt: isoDateTimeSchema.nullable(),
  createdBy: z.object({ id: userIdSchema, name: z.string() }).nullable(),
  createdAt: isoDateTimeSchema,
  // Whether the requesting user may revoke it.
  revocable: z.boolean(),
});
export type ShareLink = z.infer<typeof shareLinkSchema>;

export const shareLinkListSchema = z.array(shareLinkSchema);

export const workspaceShareLinkSchema = shareLinkSchema.extend({ boardTitle: z.string() });
export type WorkspaceShareLink = z.infer<typeof workspaceShareLinkSchema>;
export const workspaceShareLinkListSchema = z.array(workspaceShareLinkSchema);

export const shareLinkCreateSchema = z
  .object({
    password: z.string().min(4).max(200).nullable().default(null),
    expiresAt: isoDateTimeSchema.nullable().default(null),
  })
  .refine((link) => link.expiresAt === null || Date.parse(link.expiresAt) > Date.now(), {
    path: ['expiresAt'],
    message: 'The expiry is in the past',
  });
export type ShareLinkCreate = z.infer<typeof shareLinkCreateSchema>;

/** Before it is opened, a link reveals only whether it asks for a password. */
export const sharedBoardGateSchema = z.object({ needsPassword: z.boolean() });
export type SharedBoardGate = z.infer<typeof sharedBoardGateSchema>;

export const sharedBoardOpenSchema = z.object({
  password: z.string().max(200).nullable().default(null),
});
export type SharedBoardOpen = z.infer<typeof sharedBoardOpenSchema>;

export const sharedBoardSchema = z.object({ boardId: boardIdSchema, title: z.string() });
export type SharedBoard = z.infer<typeof sharedBoardSchema>;
