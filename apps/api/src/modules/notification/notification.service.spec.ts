import type { NoteMention } from '@moodynote/board-doc';
import {
  commentBodyOf,
  type BoardId,
  type CommentBody,
  type CommentId,
  type ElementId,
  type NotificationPayload,
  type UserId,
  type WorkspaceId,
} from '@moodynote/shared-types';
import type { IndexedMention, MentionSource } from './notification.repository';
import { excerptOf, NotificationService } from './notification.service';

const WORKSPACE = '01a03f32-0000-7000-8000-0000000000f1' as WorkspaceId;
const BOARD = '01a03f32-0000-7000-8000-000000000001' as BoardId;
const CARD = '01a03f32-0000-7000-8000-0000000000c1' as ElementId;
const NOTE = '01a03f32-0000-7000-8000-0000000000c2';
const ADA = '01a03f32-0000-7000-8000-0000000000a1' as UserId;
const BO = '01a03f32-0000-7000-8000-0000000000a2' as UserId;
const CY = '01a03f32-0000-7000-8000-0000000000a3' as UserId;
const STRANGER = '01a03f32-0000-7000-8000-0000000000a9';
const OTHER_BOARD = '01a03f32-0000-7000-8000-0000000000b2';

const place = { workspaceId: WORKSPACE, boardId: BOARD, boardTitle: 'Moodboard', elementId: CARD };

const mentioning = (...ids: string[]): CommentBody => ({
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Look ' },
        ...ids.map((id) => ({
          type: 'mention' as const,
          attrs: { id, label: 'Someone', mentionSuggestionChar: '@' as const },
        })),
      ],
    },
  ],
});

const setUp = (
  usersWithAccess: readonly string[] = [ADA, BO, CY],
  usersWantingEmail: readonly string[] = [],
) => {
  const index = new Map<string, IndexedMention[]>();
  const keyOf = (source: MentionSource) =>
    source.type === 'comment' ? `comment:${source.sourceId}` : `note:${source.boardId}`;
  const told: { userId: string; payload: NotificationPayload; emailedAt: Date | null }[] = [];
  const pushed: string[][] = [];
  const mentioned: { userIds: readonly string[]; source: string; byId: string | null }[] = [];
  const service = new NotificationService(
    {
      mentionsOf: (source: MentionSource) => Promise.resolve(index.get(keyOf(source)) ?? []),
      replaceMentions: (source: MentionSource, current: IndexedMention[]) => {
        index.set(keyOf(source), [...current]);
        return Promise.resolve();
      },
      boardsOfWorkspace: (_workspace: string, ids: string[]) =>
        Promise.resolve(ids.filter((id) => id === BOARD)),
      insert: (
        rows: { userId: string; payload: NotificationPayload; emailedAt: Date | null }[],
      ) => {
        told.push(...rows);
        return Promise.resolve();
      },
      wantingEmail: (ids: string[]) =>
        Promise.resolve(new Set(ids.filter((id) => usersWantingEmail.includes(id)))),
    } as never,
    {
      notificationsChanged: (ids: string[]) => {
        pushed.push(ids);
        return Promise.resolve();
      },
    } as never,
    {
      findAccessSources: (userId: string) =>
        Promise.resolve(usersWithAccess.includes(userId) ? [{ type: 'direct' }] : []),
    } as never,
    { sender: () => Promise.resolve(null) } as never,
    {
      mentioned: (input: (typeof mentioned)[number]) => {
        mentioned.push(input);
        return Promise.resolve();
      },
    } as never,
  );
  return { service, index, told, pushed, mentioned };
};

const noteMention = (id: string, authorId: string | null = BO): NoteMention => ({
  elementId: NOTE,
  char: '@',
  id,
  authorId,
  noteText: 'Ask   Ada\nabout it',
});

describe('a quote in a notification', () => {
  it('is one line, cut with an ellipsis where the bell has room', () => {
    expect(excerptOf('Too\n\ndark?  ')).toBe('Too dark?');
    const long = excerptOf('word '.repeat(60));
    expect(long.length).toBeLessThanOrEqual(140);
    expect(long.endsWith('…')).toBe(true);
  });
});

describe('a comment written', () => {
  it('tells whom it mentions and who wrote in its thread, once each, never its author', async () => {
    const { service, told, pushed } = setUp();

    await service.commentWritten({
      place,
      commentId: 'c-2' as CommentId,
      authorId: BO,
      body: mentioning(ADA, BO),
      thread: [ADA, CY, BO, CY],
    });

    expect(told.map(({ userId, payload }) => [userId, payload.kind])).toEqual([
      [ADA, 'mention'],
      [CY, 'comment'],
    ]);
    expect(told[0]?.payload).toMatchObject({
      source: 'comment',
      actorId: BO,
      commentId: 'c-2',
      excerpt: 'Look @Someone@Someone',
      boardTitle: 'Moodboard',
    });
    expect(pushed).toEqual([[ADA], [CY]]);
  });

  it('tells, when rewritten, only whom it did not mention before', async () => {
    const { service, told } = setUp();
    const comment = { place, commentId: 'c-1' as CommentId, authorId: BO, thread: [] };

    await service.commentWritten({ ...comment, body: mentioning(ADA) });
    await service.commentWritten({ ...comment, body: mentioning(ADA, CY) });
    await service.commentWritten({ ...comment, body: commentBodyOf('No one') });

    expect(told.map(({ userId }) => userId)).toEqual([ADA, CY]);
  });

  it("tells the workspace's webhooks of each new mention, and not of a reply", async () => {
    const { service, mentioned } = setUp();

    await service.commentWritten({
      place,
      commentId: 'c-3' as CommentId,
      authorId: BO,
      body: mentioning(ADA),
      thread: [CY],
    });

    expect(mentioned).toEqual([
      expect.objectContaining({ userIds: [ADA], source: 'comment', byId: BO }),
    ]);
  });
});

describe('the notes of a board saved', () => {
  it('tells someone mentioned in a note once, the first time, with who wrote it', async () => {
    const { service, told, index } = setUp();
    const saved = (mentions: NoteMention[]) =>
      service.notesSaved({
        workspaceId: WORKSPACE,
        boardId: BOARD,
        boardTitle: 'Moodboard',
        mentions,
      });

    await saved([noteMention(ADA)]);
    await saved([noteMention(ADA)]);
    await saved([noteMention(ADA), noteMention(ADA)]);

    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({
      userId: ADA,
      payload: {
        kind: 'mention',
        source: 'note',
        actorId: BO,
        commentId: null,
        elementId: NOTE,
        excerpt: 'Ask Ada about it',
      },
    });
    expect(index.get(`note:${BOARD}`)).toEqual([{ sourceId: NOTE, userId: ADA, boardId: null }]);
  });

  it('tells again once the mention was taken out and written back', async () => {
    const { service, told } = setUp();
    const saved = (mentions: NoteMention[]) =>
      service.notesSaved({
        workspaceId: WORKSPACE,
        boardId: BOARD,
        boardTitle: 'Moodboard',
        mentions,
      });

    await saved([noteMention(ADA)]);
    await saved([]);
    await saved([noteMention(ADA)]);

    expect(told).toHaveLength(2);
  });

  it('keeps no mention pointing outside the workspace, and names no writer from outside it', async () => {
    const { service, told, index } = setUp();

    await service.notesSaved({
      workspaceId: WORKSPACE,
      boardId: BOARD,
      boardTitle: 'Moodboard',
      mentions: [
        noteMention(STRANGER),
        noteMention(CY, STRANGER),
        { ...noteMention(BOARD), char: '#' },
        { ...noteMention(OTHER_BOARD), char: '#' },
      ],
    });

    expect(told.map(({ userId, payload }) => [userId, payload.actorId])).toEqual([[CY, null]]);
    expect(index.get(`note:${BOARD}`)).toEqual([
      { sourceId: NOTE, userId: CY, boardId: null },
      { sourceId: NOTE, userId: null, boardId: BOARD },
    ]);
  });

  it('never tells the one who wrote the mention', async () => {
    const { service, told } = setUp();

    await service.notesSaved({
      workspaceId: WORKSPACE,
      boardId: BOARD,
      boardTitle: 'Moodboard',
      mentions: [noteMention(BO, BO)],
    });

    expect(told).toEqual([]);
  });
});

describe('a notification and email', () => {
  it('is marked sent from the start for whoever does not want its kind by email', async () => {
    const { service, told } = setUp([ADA, BO, CY], [CY]);

    await service.commentWritten({
      place,
      commentId: 'c-9' as CommentId,
      authorId: BO,
      body: mentioning(ADA, CY),
      thread: [],
    });

    expect(told.map(({ userId, emailedAt }) => [userId, emailedAt === null])).toEqual([
      [ADA, false],
      [CY, true],
    ]);
  });
});
