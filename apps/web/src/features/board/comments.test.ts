import { commentBodyOf, type Comment } from '@moodynote/shared-types';
import { describe, expect, it } from 'vitest';
import {
  commentBodyFromEditor,
  newestFromOthers,
  openCount,
  saysSomething,
  threadsByElement,
  writtenAgo,
} from './comments';

const CARD = '01a03f32-0000-7000-8000-0000000000c1';
const OTHER_CARD = '01a03f32-0000-7000-8000-0000000000c2';

const comment = (id: string, overrides: Partial<Comment> = {}): Comment =>
  ({
    id,
    boardId: '01a03f32-0000-7000-8000-000000000001',
    elementId: CARD,
    parentCommentId: null,
    author: { id: 'u-ada', displayName: 'Ada', avatarUrl: null, handColor: 'red' },
    body: commentBodyOf(id),
    resolvedAt: null,
    resolvedBy: null,
    createdAt: '2026-11-11T20:00:00.000Z',
    updatedAt: '2026-11-11T20:00:00.000Z',
    ...overrides,
  }) as Comment;

describe('threads on cards', () => {
  it('gathers each reply under its thread, and each thread under its card', () => {
    const threads = threadsByElement([
      comment('t-1'),
      comment('t-2', { elementId: OTHER_CARD as Comment['elementId'] }),
      comment('r-1', { parentCommentId: 't-1' as Comment['id'] }),
      comment('r-2', { parentCommentId: 't-1' as Comment['id'] }),
    ]);

    const onCard = threads.get(CARD as Comment['elementId']);
    expect(onCard?.map((thread) => thread.root.id)).toEqual(['t-1']);
    expect(onCard?.[0]?.replies.map((reply) => reply.id)).toEqual(['r-1', 'r-2']);
    expect(threads.get(OTHER_CARD as Comment['elementId'])?.[0]?.root.id).toBe('t-2');
  });

  it('leaves out a reply whose thread is not there', () => {
    const threads = threadsByElement([
      comment('r-1', { parentCommentId: 'gone' as Comment['id'] }),
    ]);
    expect(threads.size).toBe(0);
  });

  it('counts every comment of the open threads for the badge, and none of a resolved one', () => {
    const threads =
      threadsByElement([
        comment('t-1'),
        comment('r-1', { parentCommentId: 't-1' as Comment['id'] }),
        comment('t-2', { resolvedAt: '2026-11-11T21:00:00.000Z' }),
        comment('r-2', { parentCommentId: 't-2' as Comment['id'] }),
      ]).get(CARD as Comment['elementId']) ?? [];

    expect(openCount(threads)).toBe(2);
  });

  it("finds when someone else last wrote in an open thread, leaving out one's own", () => {
    const me = 'u-me' as Comment['author']['id'];
    const myAuthor = { id: me, displayName: 'Me', avatarUrl: null, handColor: 'blue' };
    const threads =
      threadsByElement([
        comment('t-1', { createdAt: '2026-11-11T20:00:00.000Z' }),
        comment('r-1', {
          parentCommentId: 't-1' as Comment['id'],
          createdAt: '2026-11-11T20:05:00.000Z',
        }),
        comment('r-2', {
          parentCommentId: 't-1' as Comment['id'],
          author: myAuthor as Comment['author'],
          createdAt: '2026-11-11T20:09:00.000Z',
        }),
        comment('t-2', {
          resolvedAt: '2026-11-11T21:00:00.000Z',
          createdAt: '2026-11-11T20:30:00.000Z',
        }),
      ]).get(CARD as Comment['elementId']) ?? [];

    expect(newestFromOthers(threads, me)).toBe(Date.parse('2026-11-11T20:05:00.000Z'));
    expect(newestFromOthers([], me)).toBe(0);
  });
});

describe('when a comment was written', () => {
  const now = Date.parse('2026-11-11T22:00:00.000Z');

  it('is just now under a minute, then minutes, hours and days, then a date', () => {
    expect(writtenAgo('2026-11-11T21:59:30.000Z', now, 'en')).toBeNull();
    expect(writtenAgo('2026-11-11T21:55:00.000Z', now, 'en')).toBe('5 minutes ago');
    expect(writtenAgo('2026-11-11T19:00:00.000Z', now, 'en')).toBe('3 hours ago');
    expect(writtenAgo('2026-11-10T21:00:00.000Z', now, 'en')).toBe('yesterday');
    expect(writtenAgo('2026-10-01T12:00:00.000Z', now, 'en')).toBe('Oct 1');
  });
});

describe('a comment as the editor holds it', () => {
  const ADA = '01a03f32-0000-7000-8000-0000000000a1';
  const paragraph = (...content: object[]) => ({ type: 'paragraph', content });

  it('keeps its text and mentions, and leaves out the blank lines at either end', () => {
    const body = commentBodyFromEditor({
      type: 'doc',
      content: [
        { type: 'paragraph' },
        paragraph(
          { type: 'text', text: 'Ask ' },
          { type: 'mention', attrs: { id: ADA, label: 'Ada', mentionSuggestionChar: '@' } },
        ),
        { type: 'paragraph' },
        paragraph({ type: 'text', text: 'soon' }),
        paragraph({ type: 'text', text: '   ' }),
      ],
    });

    expect(body.content).toEqual([
      paragraph(
        { type: 'text', text: 'Ask ' },
        { type: 'mention', attrs: { id: ADA, label: 'Ada', mentionSuggestionChar: '@' } },
      ),
      { type: 'paragraph' },
      paragraph({ type: 'text', text: 'soon' }),
    ]);
  });

  it('drops what a comment cannot hold, and says nothing when there are no words', () => {
    const unsupportedDoc = {
      type: 'doc',
      content: [paragraph({ type: 'image' }, { type: 'mention', attrs: { id: 1 } })],
    };

    expect(commentBodyFromEditor(unsupportedDoc).content).toEqual([]);
    expect(saysSomething(unsupportedDoc)).toBe(false);
    expect(saysSomething({ type: 'doc', content: [paragraph({ type: 'text', text: 'hi' })] })).toBe(
      true,
    );
    expect(saysSomething(undefined)).toBe(false);
  });
});
