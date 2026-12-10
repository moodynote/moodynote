import { z } from 'zod';
import { handColorNameSchema } from './auth.js';
import {
  boardIdSchema,
  commentIdSchema,
  elementIdSchema,
  isoDateTimeSchema,
  userIdSchema,
} from './primitives.js';

export const COMMENT_MAX_LENGTH = 4_000;

const COMMENT_MAX_LINES = 200;

const textNodeSchema = z.object({ type: z.literal('text'), text: z.string().min(1) });

/** @ mentions a person of the workspace, # one of its boards. */
export const MENTION_CHARS = ['@', '#'] as const;
export type MentionChar = (typeof MENTION_CHARS)[number];

/** TipTap's mention node. The label, the name when written, shows once the id resolves to nothing. */
export const mentionNodeSchema = z.object({
  type: z.literal('mention'),
  attrs: z.object({
    id: z.uuid(),
    label: z.string().min(1).max(200),
    mentionSuggestionChar: z.enum(MENTION_CHARS),
  }),
});
export type MentionNode = z.infer<typeof mentionNodeSchema>;

const inlineNodeSchema = z.discriminatedUnion('type', [textNodeSchema, mentionNodeSchema]);
type InlineNode = z.infer<typeof inlineNodeSchema>;

const paragraphSchema = z.object({
  type: z.literal('paragraph'),
  content: z.array(inlineNodeSchema).max(200).optional(),
});

/** A TipTap document of plain-text paragraphs and mentions. */
export const commentBodySchema = z
  .object({
    type: z.literal('doc'),
    content: z.array(paragraphSchema).min(1).max(COMMENT_MAX_LINES),
  })
  .refine((body) => commentTextOf(body).trim() !== '', { message: 'A comment says something' })
  .refine((body) => commentTextOf(body).length <= COMMENT_MAX_LENGTH, {
    message: `A comment is at most ${String(COMMENT_MAX_LENGTH)} characters`,
  });
export type CommentBody = z.infer<typeof commentBodySchema>;

export const mentionTextOf = (mention: MentionNode): string =>
  `${mention.attrs.mentionSuggestionChar}${mention.attrs.label}`;

export function commentTextOf(body: { content: { content?: InlineNode[] }[] }): string {
  return body.content
    .map((paragraph) =>
      (paragraph.content ?? [])
        .map((node) => (node.type === 'text' ? node.text : mentionTextOf(node)))
        .join(''),
    )
    .join('\n');
}

export const commentBodyOf = (text: string): CommentBody => ({
  type: 'doc',
  content: text
    .replace(/\r\n?/g, '\n')
    .replace(/^\s*\n|\n\s*$/g, '')
    .split('\n')
    .map((line) =>
      line === ''
        ? { type: 'paragraph' as const }
        : { type: 'paragraph' as const, content: [{ type: 'text' as const, text: line }] },
    ),
});

export const mentionsOf = (body: CommentBody): MentionNode[] =>
  body.content.flatMap((paragraph) =>
    (paragraph.content ?? []).filter((node): node is MentionNode => node.type === 'mention'),
  );

// A mention whose nameOf returns null becomes plain text.
export const settleMentions = (
  body: CommentBody,
  nameOf: (char: MentionChar, id: string) => string | null,
): CommentBody => ({
  ...body,
  content: body.content.map((paragraph) => {
    if (paragraph.content === undefined) return paragraph;
    const settled: InlineNode[] = [];
    for (const node of paragraph.content) {
      const name =
        node.type === 'mention' ? nameOf(node.attrs.mentionSuggestionChar, node.attrs.id) : null;
      const settledNode: InlineNode =
        node.type === 'text'
          ? node
          : name === null
            ? { type: 'text', text: mentionTextOf(node) }
            : { ...node, attrs: { ...node.attrs, label: name.slice(0, 200) } };
      const last = settled.at(-1);
      if (settledNode.type === 'text' && last?.type === 'text') {
        settled[settled.length - 1] = { type: 'text', text: last.text + settledNode.text };
      } else {
        settled.push(settledNode);
      }
    }
    return { ...paragraph, content: settled };
  }),
});

export const commentAuthorSchema = z.object({
  id: userIdSchema,
  displayName: z.string(),
  avatarUrl: z.string().startsWith('/').nullable(),
  handColor: handColorNameSchema.nullable().catch(null),
});
export type CommentAuthor = z.infer<typeof commentAuthorSchema>;

/** Threads are one level deep, and a thread is resolved on its first comment. */
export const commentSchema = z.object({
  id: commentIdSchema,
  boardId: boardIdSchema,
  elementId: elementIdSchema,
  parentCommentId: commentIdSchema.nullable(),
  author: commentAuthorSchema,
  body: commentBodySchema,
  resolvedAt: isoDateTimeSchema.nullable(),
  resolvedBy: userIdSchema.nullable(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type Comment = z.infer<typeof commentSchema>;

export const commentCreateSchema = z.object({
  elementId: elementIdSchema,
  body: commentBodySchema,
  // Null starts a new thread.
  parentCommentId: commentIdSchema.nullable().default(null),
});
export type CommentCreate = z.infer<typeof commentCreateSchema>;

export const commentUpdateSchema = z.object({ body: commentBodySchema });
export type CommentUpdate = z.infer<typeof commentUpdateSchema>;

/** Sent by the API to the realtime service. */
export const commentsChangedSchema = z.object({ boardId: boardIdSchema });

export const commentsChangedMessageSchema = z.object({
  type: z.literal('comments-changed'),
  boardId: boardIdSchema,
});

const commaSeparatedIdsSchema = z
  .string()
  .optional()
  .transform((value) => (value === undefined || value === '' ? [] : value.split(',')))
  .pipe(z.array(z.uuid()).max(100));

export const mentionNamesQuerySchema = z.object({
  people: commaSeparatedIdsSchema,
  places: commaSeparatedIdsSchema,
});

/** Names by id: a person's current name, a deleted board's last title. */
export const mentionNamesSchema = z.object({
  people: z.record(z.string(), z.string()),
  places: z.record(z.string(), z.string()),
});
export type MentionNames = z.infer<typeof mentionNamesSchema>;
