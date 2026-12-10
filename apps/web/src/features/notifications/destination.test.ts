import type { Notification, NotificationPayload } from '@moodynote/shared-types';
import { describe, expect, it } from 'vitest';
import { destinationOf } from './destination';

const WORKSPACE = '01a03f32-0000-7000-8000-0000000000f1';
const BOARD = '01a03f32-0000-7000-8000-000000000001';
const ROOT = '01a03f32-0000-7000-8000-000000000002';
const CARD = '01a03f32-0000-7000-8000-0000000000c1';

const buildNotification = (payload: Record<string, unknown>): Notification =>
  ({
    id: '01a03f32-0000-7000-8000-0000000000e1',
    createdAt: '2026-11-13T10:00:00.000Z',
    readAt: null,
    actor: null,
    boardTitle: 'Moodboard',
    payload: payload as NotificationPayload,
  }) as Notification;

const cardLocation = {
  workspaceId: WORKSPACE,
  boardId: BOARD,
  boardTitle: 'Moodboard',
  elementId: CARD,
};

describe('where a notification leads', () => {
  it('to the card with its comments open, for a comment and a mention in one', () => {
    const reply = buildNotification({
      kind: 'comment',
      actorId: null,
      commentId: 'c',
      excerpt: '',
      ...cardLocation,
    });
    const mention = buildNotification({
      kind: 'mention',
      source: 'comment',
      actorId: null,
      commentId: 'c',
      excerpt: '',
      ...cardLocation,
    });

    expect(destinationOf(reply)).toBe(`/w/${WORKSPACE}/b/${BOARD}?focus=${CARD}&comments=1`);
    expect(destinationOf(mention)).toBe(`/w/${WORKSPACE}/b/${BOARD}?focus=${CARD}&comments=1`);
  });

  it('to the note alone, for a mention in a note', () => {
    const mention = buildNotification({
      kind: 'mention',
      source: 'note',
      actorId: null,
      commentId: null,
      excerpt: '',
      ...cardLocation,
    });

    expect(destinationOf(mention)).toBe(`/w/${WORKSPACE}/b/${BOARD}?focus=${CARD}`);
  });

  it('to the board a workspace opens onto', () => {
    const added = buildNotification({
      kind: 'workspace',
      change: 'added',
      actorId: null,
      workspaceId: WORKSPACE,
      workspaceName: 'Studio',
      rootBoardId: ROOT,
      role: 'editor',
    });

    expect(destinationOf(added)).toBe(`/w/${WORKSPACE}/b/${ROOT}`);
  });
});
