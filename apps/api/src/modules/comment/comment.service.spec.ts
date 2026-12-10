import {
  commentBodyOf,
  type BoardId,
  type CommentId,
  type ElementId,
  type UserId,
} from '@moodynote/shared-types';
import type { CommentWithAuthor } from './comment.repository';
import { CommentService, type Actor } from './comment.service';

const BOARD = '01a03f32-0000-7000-8000-000000000001' as BoardId;
const OTHER_BOARD = '01a03f32-0000-7000-8000-000000000002' as BoardId;
const WORKSPACE = '01a03f32-0000-7000-8000-0000000000f1';
const CARD = '01a03f32-0000-7000-8000-0000000000c1' as ElementId;
const OTHER_CARD = '01a03f32-0000-7000-8000-0000000000c2' as ElementId;
const ADA = { id: 'u-ada' as UserId, role: 'commenter' } satisfies Actor;
const BO = { id: 'u-bo' as UserId, role: 'editor' } satisfies Actor;
const OWNER = { id: 'u-owner' as UserId, role: 'owner' } satisfies Actor;

const row = (id: string, overrides: Partial<CommentWithAuthor> = {}): CommentWithAuthor => ({
  id,
  boardId: BOARD,
  elementId: CARD,
  authorId: ADA.id,
  richText: commentBodyOf('Too dark?'),
  parentCommentId: null,
  resolvedAt: null,
  resolvedBy: null,
  createdAt: new Date(0),
  updatedAt: new Date(0),
  authorName: 'Ada',
  authorAvatarVersion: null,
  authorHandColor: 'red',
  ...overrides,
});

const setUp = (rows: CommentWithAuthor[]) => {
  const stored = new Map(rows.map((entry) => [entry.id, entry]));
  const writes: unknown[][] = [];
  const told: BoardId[] = [];
  const repository = {
    listByBoard: () => Promise.resolve([...stored.values()]),
    findById: (id: string) => Promise.resolve(stored.get(id) ?? null),
    insert: (comment: { id: string; elementId: string; parentCommentId: string | null }) => {
      writes.push(['insert', comment]);
      stored.set(comment.id, row(comment.id, comment));
      return Promise.resolve();
    },
    updateText: (...args: unknown[]) => {
      writes.push(['updateText', ...args]);
      return Promise.resolve();
    },
    setResolved: (...args: unknown[]) => {
      writes.push(['setResolved', ...args]);
      return Promise.resolve();
    },
    remove: (...args: unknown[]) => {
      writes.push(['remove', ...args]);
      return Promise.resolve();
    },
    listThread: (rootId: string) =>
      Promise.resolve(
        [...stored.values()]
          .filter((entry) => entry.id === rootId || entry.parentCommentId === rootId)
          .map((entry) => ({ id: entry.id, authorId: entry.authorId })),
      ),
  };
  const notified: unknown[][] = [];
  const notifications = {
    commentWritten: (input: unknown) => {
      notified.push(['written', input]);
      return Promise.resolve();
    },
    commentsRemoved: (ids: unknown) => {
      notified.push(['removed', ids]);
      return Promise.resolve();
    },
  };
  const boards = {
    findById: () => Promise.resolve({ workspaceId: WORKSPACE, title: 'Moodboard' }),
  };
  const announced: unknown[] = [];
  const webhooks = {
    commentCreated: (input: unknown) => {
      announced.push(input);
      return Promise.resolve();
    },
  };
  const notifier = {
    commentsChanged: (boardId: BoardId) => {
      told.push(boardId);
      return Promise.resolve();
    },
  };
  return {
    service: new CommentService(
      repository as never,
      notifier as never,
      {
        settle: (_board: BoardId, body: unknown) => Promise.resolve(body),
      } as never,
      notifications as never,
      boards as never,
      webhooks as never,
    ),
    announced,
    writes,
    told,
    notified,
  };
};

describe('CommentService', () => {
  it('starts a thread on the card it names, and tells the board', async () => {
    const { service, writes, told } = setUp([]);

    const created = await service.create(BOARD, ADA.id, {
      elementId: CARD,
      body: commentBodyOf('Too dark?'),
      parentCommentId: null,
    });

    expect(created.elementId).toBe(CARD);
    expect(created.author).toEqual({
      id: ADA.id,
      displayName: 'Ada',
      avatarUrl: null,
      handColor: 'red',
    });
    expect(writes).toHaveLength(1);
    expect(told).toEqual([BOARD]);
  });

  it("puts a reply on its thread's card, whatever card the request named", async () => {
    const { service, writes } = setUp([row('c-1')]);

    await service.create(BOARD, BO.id, {
      elementId: OTHER_CARD,
      body: commentBodyOf('Lighter then'),
      parentCommentId: 'c-1' as CommentId,
    });

    expect(writes[0]?.[1]).toMatchObject({ elementId: CARD, parentCommentId: 'c-1' });
  });

  it('tells who wrote in the thread of a reply, and nobody of a new thread', async () => {
    const { service, notified } = setUp([
      row('c-1', { authorId: ADA.id }),
      row('c-2', { parentCommentId: 'c-1', authorId: OWNER.id }),
    ]);

    await service.create(BOARD, BO.id, {
      elementId: CARD,
      body: commentBodyOf('Lighter then'),
      parentCommentId: 'c-1' as CommentId,
    });
    await service.create(BOARD, BO.id, {
      elementId: OTHER_CARD,
      body: commentBodyOf('New thought'),
      parentCommentId: null,
    });

    expect(notified[0]).toMatchObject([
      'written',
      {
        authorId: BO.id,
        thread: [ADA.id, OWNER.id],
        place: { workspaceId: WORKSPACE, boardId: BOARD, boardTitle: 'Moodboard', elementId: CARD },
      },
    ]);
    expect(notified[1]).toMatchObject(['written', { thread: [] }]);
  });

  it('forgets the mentions of a whole thread when its first comment goes', async () => {
    const { service, notified } = setUp([row('c-1'), row('c-2', { parentCommentId: 'c-1' })]);

    await service.remove(BOARD, ADA, 'c-1' as CommentId);

    expect(notified).toEqual([['removed', ['c-1', 'c-2']]]);
  });

  it('refuses a reply to a reply', async () => {
    const { service, writes } = setUp([row('c-1'), row('c-2', { parentCommentId: 'c-1' })]);

    await expect(
      service.create(BOARD, BO.id, {
        elementId: CARD,
        body: commentBodyOf('Deeper'),
        parentCommentId: 'c-2' as CommentId,
      }),
    ).rejects.toMatchObject({ code: 'COMMENT_NESTING_TOO_DEEP' });
    expect(writes).toHaveLength(0);
  });

  it('knows no comment of another board', async () => {
    const { service } = setUp([row('c-1', { boardId: OTHER_BOARD })]);

    await expect(service.remove(BOARD, OWNER, 'c-1' as CommentId)).rejects.toMatchObject({
      code: 'COMMENT_NOT_FOUND',
    });
  });

  it("tells the workspace's webhooks of a comment written, and not of one rewritten", async () => {
    const { service, announced } = setUp([row('c-1')]);

    await service.edit(BOARD, ADA, 'c-1' as CommentId, commentBodyOf('Too dark, really'));
    await service.create(BOARD, BO.id, {
      elementId: CARD,
      body: commentBodyOf('Lighter then'),
      parentCommentId: null,
    });

    expect(announced).toEqual([
      expect.objectContaining({
        boardId: BOARD,
        cardId: CARD,
        author: { id: BO.id, name: expect.any(String) as unknown },
        text: 'Lighter then',
      }),
    ]);
  });

  it('lets only the author rewrite a comment, whatever the role of whoever else tries', async () => {
    const { service, writes } = setUp([row('c-1')]);

    await expect(
      service.edit(BOARD, OWNER, 'c-1' as CommentId, commentBodyOf('Not mine')),
    ).rejects.toMatchObject({ code: 'COMMENT_AUTHOR_ONLY' });
    await service.edit(BOARD, ADA, 'c-1' as CommentId, commentBodyOf('Too dark, really'));

    expect(writes).toEqual([['updateText', 'c-1', commentBodyOf('Too dark, really')]]);
  });

  it('lets the author or a workspace owner remove a comment, and nobody else', async () => {
    const { service, writes } = setUp([row('c-1')]);

    await expect(service.remove(BOARD, BO, 'c-1' as CommentId)).rejects.toMatchObject({
      code: 'COMMENT_AUTHOR_ONLY',
    });
    await service.remove(BOARD, OWNER, 'c-1' as CommentId);
    await service.remove(BOARD, ADA, 'c-1' as CommentId);

    expect(writes).toEqual([
      ['remove', 'c-1'],
      ['remove', 'c-1'],
    ]);
  });

  it('resolves and reopens a thread as a whole, from any comment in it', async () => {
    const { service, writes } = setUp([row('c-1'), row('c-2', { parentCommentId: 'c-1' })]);

    await service.setResolved(BOARD, BO, 'c-2' as CommentId, true);
    await service.setResolved(BOARD, BO, 'c-1' as CommentId, false);

    expect(writes).toEqual([
      ['setResolved', 'c-1', BO.id],
      ['setResolved', 'c-1', null],
    ]);
  });
});
