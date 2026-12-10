import type { Notification, NotificationPayload } from '@moodynote/shared-types';
import { notificationEmail, sentenceOf } from './notification-email';

const WORKSPACE = '01a03f32-0000-7000-8000-0000000000f1';
const BOARD = '01a03f32-0000-7000-8000-000000000001';
const ROOT = '01a03f32-0000-7000-8000-000000000002';
const CARD = '01a03f32-0000-7000-8000-0000000000c1';
const place = { workspaceId: WORKSPACE, boardId: BOARD, boardTitle: 'Old title', elementId: CARD };

const makeNotification = (
  payload: Record<string, unknown>,
  actor: string | null = 'Ada',
): Notification =>
  ({
    id: '01a03f32-0000-7000-8000-0000000000e1',
    createdAt: '2026-11-13T09:00:00.000Z',
    readAt: null,
    actor: actor === null ? null : { id: WORKSPACE, name: actor, avatarUrl: null },
    boardTitle: 'Moodboard',
    payload: payload as NotificationPayload,
  }) as Notification;

const mention = makeNotification({
  kind: 'mention',
  source: 'comment',
  actorId: null,
  commentId: 'c',
  excerpt: 'Look <here>',
  ...place,
});

describe('what a notification says by email', () => {
  it('says what the bell says', () => {
    expect(sentenceOf(mention)).toBe('Ada mentioned you in a comment');
    expect(
      sentenceOf(
        makeNotification(
          {
            kind: 'mention',
            source: 'note',
            actorId: null,
            commentId: null,
            excerpt: '',
            ...place,
          },
          null,
        ),
      ),
    ).toBe('Someone mentioned you in a note');
    expect(
      sentenceOf(
        makeNotification({ kind: 'comment', actorId: null, commentId: 'c', excerpt: '', ...place }),
      ),
    ).toBe('Ada replied in a thread you wrote in');
    expect(
      sentenceOf(
        makeNotification({
          kind: 'workspace',
          change: 'role',
          actorId: null,
          workspaceId: WORKSPACE,
          workspaceName: 'Studio',
          rootBoardId: ROOT,
          role: 'editor',
        }),
      ),
    ).toBe('Ada made you Editor in Studio');
  });

  it('is its own subject alone, and links to the place and to the settings', () => {
    const email = notificationEmail([mention], {
      publicUrl: 'https://moody.example/',
      isDigest: false,
    });

    expect(email.subject).toBe('Ada mentioned you in a comment');
    expect(email.text).toBe(
      [
        'Ada mentioned you in a comment\non Moodboard\n“Look <here>”',
        `https://moody.example/w/${WORKSPACE}/b/${BOARD}?focus=${CARD}&comments=1`,
      ].join('\n') + '\n\nNotification settings: https://moody.example/settings',
    );
    expect(email.html).toContain('“Look &#60;here&#62;”');
    expect(email.html).not.toContain('<here>');
  });

  it('is counted when there are several, or in the morning summary', () => {
    const options = { publicUrl: 'https://moody.example', isDigest: false };

    expect(notificationEmail([mention, mention], options).subject).toBe('2 new notifications');
    expect(notificationEmail([mention], { ...options, isDigest: true }).subject).toBe(
      'Daily summary: 1 notification',
    );
  });
});
