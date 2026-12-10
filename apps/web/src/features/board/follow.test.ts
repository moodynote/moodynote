import type { BoardId } from '@moodynote/shared-types';
import { describe, expect, it } from 'vitest';
import {
  movedIn,
  NOT_FOLLOWING,
  onMoved,
  onPresentation,
  presentationIn,
  presentingAfter,
  rectOf,
  visibleRect,
  type Follow,
  type Here,
} from './follow';

const ROOT = '11111111-1111-4111-8111-111111111111' as BoardId;
const SKETCHES = '11111111-1111-4111-8111-111111111112' as BoardId;
const WORKSPACE = '44444444-4444-4444-8444-444444444444';
const ADA = '22222222-2222-4222-8222-222222222222';
const ME = '33333333-3333-4333-8333-333333333333';

const idle: Here = { me: ME, boardId: ROOT, busy: false, readOnly: false };
const busy: Here = { ...idle, busy: true };

describe('a presentation', () => {
  it('takes along at once whoever is idle on the presenter board', () => {
    expect(onPresentation(NOT_FOLLOWING, { presenterId: ADA, boardId: ROOT }, idle, null)).toEqual({
      follow: { kind: 'following', userId: ADA, startedByPresentation: true },
      goTo: null,
    });
  });

  it('asks whoever is working, unless they cannot write anyway', () => {
    expect(onPresentation(NOT_FOLLOWING, { presenterId: ADA, boardId: ROOT }, busy, null)).toEqual({
      follow: { kind: 'invited', userId: ADA, boardId: ROOT },
      goTo: null,
    });
    expect(
      onPresentation(
        NOT_FOLLOWING,
        { presenterId: ADA, boardId: ROOT },
        { ...busy, readOnly: true },
        null,
      ).follow.kind,
    ).toBe('following');
  });

  it('asks whoever is on another board, and never asks again once turned down', () => {
    const presentation = { presenterId: ADA, boardId: SKETCHES };
    expect(onPresentation(NOT_FOLLOWING, presentation, idle, null).follow).toEqual({
      kind: 'invited',
      userId: ADA,
      boardId: SKETCHES,
    });
    expect(onPresentation(NOT_FOLLOWING, presentation, idle, ADA).follow).toBe(NOT_FOLLOWING);
  });

  it("leaves a follower where the presenter's arrival took them, whatever board it names", () => {
    const following: Follow = { kind: 'following', userId: ADA, startedByPresentation: true };
    expect(onPresentation(following, { presenterId: ADA, boardId: SKETCHES }, idle, null)).toEqual({
      follow: following,
      goTo: null,
    });
  });

  it('leaves alone someone who looked away, and the presenter themselves', () => {
    const paused: Follow = { kind: 'paused', userId: ADA, startedByPresentation: true };
    expect(onPresentation(paused, { presenterId: ADA, boardId: SKETCHES }, idle, null).follow).toBe(
      paused,
    );
    expect(
      onPresentation(NOT_FOLLOWING, { presenterId: ME, boardId: ROOT }, idle, null).follow,
    ).toBe(NOT_FOLLOWING);
  });

  it('when it ends, ends what it started and keeps what was chosen by hand', () => {
    const presented: Follow = { kind: 'following', userId: ADA, startedByPresentation: true };
    const chosen: Follow = { kind: 'following', userId: ADA, startedByPresentation: false };
    const invited: Follow = { kind: 'invited', userId: ADA, boardId: ROOT };
    expect(onPresentation(presented, null, idle, null).follow).toBe(NOT_FOLLOWING);
    expect(onPresentation(invited, null, idle, null).follow).toBe(NOT_FOLLOWING);
    expect(onPresentation(chosen, null, idle, null).follow).toBe(chosen);
  });
});

describe('presenting, as the service tells it', () => {
  const myPresentation = { presenterId: ME, boardId: ROOT };
  const adaPresentation = { presenterId: ADA, boardId: ROOT };

  it('is taken up by a screen opened in the middle of it', () => {
    expect(presentingAfter(false, null, myPresentation, ME)).toEqual({
      presenting: true,
      asked: null,
    });
  });

  it('is let go once over or taken by someone else, from another screen or by the grace', () => {
    expect(presentingAfter(true, null, null, ME)).toEqual({ presenting: false, asked: null });
    expect(presentingAfter(true, null, adaPresentation, ME)).toEqual({
      presenting: false,
      asked: null,
    });
  });

  it('is not undone by what was said before this screen asked', () => {
    expect(presentingAfter(false, 'off', myPresentation, ME)).toEqual({
      presenting: false,
      asked: 'off',
    });
    expect(presentingAfter(false, 'off', null, ME)).toEqual({ presenting: false, asked: null });
    expect(presentingAfter(true, 'on', null, ME)).toEqual({ presenting: true, asked: 'on' });
    expect(presentingAfter(true, 'on', myPresentation, ME)).toEqual({
      presenting: true,
      asked: null,
    });
  });
});

describe('someone opening another board', () => {
  it('takes along whoever follows them, and nobody else', () => {
    const following: Follow = { kind: 'following', userId: ADA, startedByPresentation: false };
    expect(onMoved(following, { userId: ADA, boardId: SKETCHES }, idle).goTo).toBe(SKETCHES);
    expect(onMoved(following, { userId: ME, boardId: SKETCHES }, idle).goTo).toBeNull();
    expect(onMoved(NOT_FOLLOWING, { userId: ADA, boardId: SKETCHES }, idle).goTo).toBeNull();
    expect(onMoved(following, { userId: ADA, boardId: ROOT }, idle).goTo).toBeNull();
  });
});

describe('the messages', () => {
  it('read a presentation, its end, and who moved where, and nothing else', () => {
    expect(
      presentationIn(
        JSON.stringify({
          type: 'presentation',
          workspaceId: WORKSPACE,
          presenterId: ADA,
          boardId: ROOT,
        }),
      ),
    ).toEqual({ presenterId: ADA, boardId: ROOT });
    expect(
      presentationIn(
        JSON.stringify({
          type: 'presentation',
          workspaceId: WORKSPACE,
          presenterId: null,
          boardId: null,
        }),
      ),
    ).toBeNull();
    expect(presentationIn(JSON.stringify({ type: 'boards-changed', workspaceId: WORKSPACE }))).toBe(
      undefined,
    );
    expect(movedIn(JSON.stringify({ type: 'moved', userId: ADA, boardId: SKETCHES }))).toEqual({
      userId: ADA,
      boardId: SKETCHES,
    });
    expect(movedIn('not json')).toBeNull();
  });
});

describe('the view', () => {
  it('is the rectangle of the board on screen, read back only when it is one', () => {
    expect(visibleRect({ x: -200, y: 100, scale: 2 }, { width: 800, height: 600 })).toEqual({
      x: 100,
      y: -50,
      width: 400,
      height: 300,
    });
    expect(rectOf({ x: 1, y: 2, width: 3, height: 4 })).toEqual({
      x: 1,
      y: 2,
      width: 3,
      height: 4,
    });
    expect(rectOf({ x: 1, y: 2, width: 0, height: 4 })).toBeNull();
    expect(rectOf('nope')).toBeNull();
  });
});
