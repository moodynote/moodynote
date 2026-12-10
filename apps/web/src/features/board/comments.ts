import type { Comment, CommentBody, ElementId, UserId } from '@moodynote/shared-types';

export type Thread = { root: Comment; replies: Comment[] };

export const threadsByElement = (comments: readonly Comment[]): Map<ElementId, Thread[]> => {
  const threads = new Map<string, Thread>();
  for (const comment of comments) {
    if (comment.parentCommentId === null) threads.set(comment.id, { root: comment, replies: [] });
  }
  for (const comment of comments) {
    if (comment.parentCommentId !== null)
      threads.get(comment.parentCommentId)?.replies.push(comment);
  }

  const byElement = new Map<ElementId, Thread[]>();
  for (const thread of threads.values()) {
    const elementThreads = byElement.get(thread.root.elementId);
    if (elementThreads === undefined) byElement.set(thread.root.elementId, [thread]);
    else elementThreads.push(thread);
  }
  return byElement;
};

export const isOpen = (thread: Thread): boolean => thread.root.resolvedAt === null;

export const openCount = (threads: readonly Thread[]): number =>
  threads.filter(isOpen).reduce((count, thread) => count + 1 + thread.replies.length, 0);

// Epoch milliseconds, or 0 when no one else has written in an open thread.
export const newestFromOthers = (threads: readonly Thread[], me: UserId | null): number => {
  let newest = 0;
  for (const thread of threads.filter(isOpen)) {
    for (const comment of [thread.root, ...thread.replies]) {
      if (comment.author.id === me) continue;
      newest = Math.max(newest, Date.parse(comment.createdAt));
    }
  }
  return newest;
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;

// Null under a minute, for the caller to word as just now.
export const writtenAgo = (iso: string, now: number, locale: string): string | null => {
  const age = now - Date.parse(iso);
  if (age < MINUTE) return null;
  const relativeFormat = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
  if (age < HOUR) return relativeFormat.format(-Math.floor(age / MINUTE), 'minute');
  if (age < DAY) return relativeFormat.format(-Math.floor(age / HOUR), 'hour');
  if (age < WEEK) return relativeFormat.format(-Math.floor(age / DAY), 'day');
  return new Date(iso).toLocaleDateString(locale, { day: 'numeric', month: 'short' });
};

export type EditorContent = {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  content?: EditorContent[];
};

type Inline = CommentBody['content'][number]['content'] & object;

const inlineOf = (node: EditorContent): Inline => {
  if (node.type === 'text' && typeof node.text === 'string' && node.text !== '') {
    return [{ type: 'text', text: node.text }];
  }
  const { id, label, mentionSuggestionChar: triggerCharacter } = node.attrs ?? {};
  if (
    node.type === 'mention' &&
    typeof id === 'string' &&
    typeof label === 'string' &&
    (triggerCharacter === '@' || triggerCharacter === '#')
  ) {
    return [{ type: 'mention', attrs: { id, label, mentionSuggestionChar: triggerCharacter } }];
  }
  return [];
};

const isBlank = (paragraph: CommentBody['content'][number]): boolean =>
  (paragraph.content ?? []).every((node) => node.type === 'text' && node.text.trim() === '');

export const commentBodyFromEditor = (doc: EditorContent): CommentBody => {
  const paragraphs = (doc.content ?? []).map((paragraph) => {
    const content = (paragraph.content ?? []).flatMap(inlineOf);
    return content.length === 0
      ? { type: 'paragraph' as const }
      : { type: 'paragraph' as const, content };
  });
  let first = 0;
  let last = paragraphs.length - 1;
  while (first <= last && isBlank(paragraphs[first] ?? { type: 'paragraph' })) first += 1;
  while (last >= first && isBlank(paragraphs[last] ?? { type: 'paragraph' })) last -= 1;
  return { type: 'doc', content: paragraphs.slice(first, last + 1) };
};

export const saysSomething = (doc: EditorContent | undefined): boolean =>
  doc !== undefined && commentBodyFromEditor(doc).content.length > 0;
