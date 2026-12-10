import type { BoardId } from '@moodynote/shared-types';
import { useEffect, useRef, type RefObject } from 'react';
import type { Awareness } from 'y-protocols/awareness';
import type { Rect, Viewport } from './canvas/geometry';
import {
  BUSY_FOR_MS,
  FOLLOWING_FIELD,
  NOT_FOLLOWING,
  onMoved,
  onPresentation,
  presentingAfter,
  rectOf,
  sameRect,
  VIEW_FIELD,
  visibleRect,
  type FollowStep,
  type Here,
} from './follow';
import { useFollowStore, type Person } from './follow-store';
import { handOf, useFramedField, type Hand } from './presence';

export const followMovedAway = (): void => {
  const { follow, set: setFollow } = useFollowStore.getState();
  if (follow.kind === 'following') setFollow({ follow: { ...follow, kind: 'paused' } });
};

// Module scope: the canvas remounts for every board, and each message is acted on once.
const handledMessages = { presentation: 0, moved: 0 };

const asRecord = (value: unknown): Record<string, unknown> | null =>
  value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : null;

export const useFollowing = ({
  awareness,
  send,
  boardId,
  me,
  readOnly,
  editing,
  viewport,
  surface,
  showRect,
  hands,
  goTo,
}: {
  awareness: Awareness | null;
  send: ((payload: string) => void) | null;
  boardId: BoardId | undefined;
  me: string | undefined;
  readOnly: boolean;
  editing: boolean;
  viewport: Viewport;
  surface: RefObject<HTMLElement | null>;
  showRect: (rect: Rect) => void;
  hands: ReadonlyMap<number, Hand>;
  goTo: (boardId: BoardId) => void;
}): void => {
  const follow = useFollowStore((state) => state.follow);
  const presenting = useFollowStore((state) => state.presenting);
  const presentationMessageCount = useFollowStore((state) => state.presentationMessageCount);
  const movedMessageCount = useFollowStore((state) => state.movedMessageCount);
  const publishView = useFramedField<Rect>(awareness, VIEW_FIELD, sameRect);

  const lastTouchAt = useRef(0);
  const isPointerDown = useRef(false);
  const isEditing = useRef(editing);
  isEditing.current = editing;

  useEffect(() => {
    lastTouchAt.current = 0;
    const element = surface.current;
    if (element === null) return undefined;
    const recordTouch = () => {
      lastTouchAt.current = Date.now();
    };
    const onPointerDown = () => {
      isPointerDown.current = true;
      recordTouch();
    };
    const onPointerUp = () => {
      isPointerDown.current = false;
    };
    element.addEventListener('pointerdown', onPointerDown);
    element.addEventListener('wheel', recordTouch, { passive: true });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('keydown', recordTouch);
    return () => {
      element.removeEventListener('pointerdown', onPointerDown);
      element.removeEventListener('wheel', recordTouch);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('keydown', recordTouch);
    };
  }, [surface, boardId]);

  const readHere = (): Here | null =>
    me === undefined || boardId === undefined
      ? null
      : {
          me,
          boardId,
          readOnly,
          busy:
            isEditing.current ||
            isPointerDown.current ||
            Date.now() - lastTouchAt.current < BUSY_FOR_MS,
        };

  const followedTo = useRef<BoardId | null>(null);
  const previousBoard = useRef(boardId);
  useEffect(() => {
    if (previousBoard.current === boardId) return;
    previousBoard.current = boardId;
    const arrivedByFollowing = followedTo.current === boardId;
    followedTo.current = null;
    const { follow: currentFollow, set: setFollow } = useFollowStore.getState();
    if (!arrivedByFollowing && currentFollow.kind === 'following')
      setFollow({ follow: NOT_FOLLOWING });
  }, [boardId]);

  const applyFollowStep = ({ follow: nextFollow, goTo: destination }: FollowStep) => {
    useFollowStore.getState().set({ follow: nextFollow, goTo: destination });
  };

  const destination = useFollowStore((state) => state.goTo);
  useEffect(() => {
    if (destination === null) return;
    useFollowStore.getState().set({ goTo: null });
    if (destination === boardId) return;
    followedTo.current = destination;
    goTo(destination);
  }, [destination, boardId, goTo]);

  const sentPresenting = useRef(false);
  useEffect(() => {
    if (send === null || presenting === sentPresenting.current) return;
    sentPresenting.current = presenting;
    useFollowStore.getState().set({ asked: presenting ? 'on' : 'off' });
    send(JSON.stringify({ type: 'present', on: presenting }));
  }, [send, presenting]);

  useEffect(() => {
    if (presentationMessageCount === handledMessages.presentation) return;
    handledMessages.presentation = presentationMessageCount;
    const here = readHere();
    if (here === null) return;
    const {
      follow: currentFollow,
      presentation,
      declinedPresenterId,
      presenting: isPresenting,
      asked,
      set: setFollow,
    } = useFollowStore.getState();
    const nextPresenting = presentingAfter(isPresenting, asked, presentation, here.me);
    if (!nextPresenting.presenting) sentPresenting.current = false;
    if (nextPresenting.presenting !== isPresenting || nextPresenting.asked !== asked)
      setFollow(nextPresenting);
    applyFollowStep(onPresentation(currentFollow, presentation, here, declinedPresenterId));
  }, [presentationMessageCount]);

  useEffect(() => {
    if (movedMessageCount === handledMessages.moved) return;
    handledMessages.moved = movedMessageCount;
    const here = readHere();
    const { follow: currentFollow, moved } = useFollowStore.getState();
    if (here === null || moved === null) return;
    applyFollowStep(onMoved(currentFollow, moved, here));
  }, [movedMessageCount]);

  useEffect(() => {
    const element = surface.current;
    if (element === null) return;
    const { width, height } = element.getBoundingClientRect();
    if (width > 0 && height > 0) publishView(visibleRect(viewport, { width, height }));
  }, [viewport, surface, publishView]);

  const followedUserId = follow.kind === 'following' ? follow.userId : null;
  useEffect(() => {
    awareness?.setLocalStateField(FOLLOWING_FIELD, followedUserId);
  }, [awareness, followedUserId]);

  useEffect(() => {
    const people = new Map<string, Person>();
    for (const hand of hands.values()) {
      if (hand.id !== me && !people.has(hand.id)) {
        people.set(hand.id, { id: hand.id, name: hand.name, color: hand.color });
      }
    }
    useFollowStore.getState().set({ people: [...people.values()] });
  }, [hands, me]);

  const shownView = useRef<Rect | null>(null);
  useEffect(() => {
    shownView.current = null;
    if (awareness === null) return undefined;
    const readAwareness = () => {
      const followers = new Set<string>();
      let view: Rect | null = null;
      for (const [clientId, state] of awareness.getStates()) {
        if (clientId === awareness.clientID) continue;
        const hand = handOf(state);
        if (hand === null) continue;
        const fields = asRecord(state);
        if (fields?.[FOLLOWING_FIELD] === me) followers.add(hand.id);
        if (followedUserId !== null && hand.id === followedUserId && view === null)
          view = rectOf(fields?.[VIEW_FIELD]);
      }
      const store = useFollowStore.getState();
      if (store.followerCount !== followers.size) store.set({ followerCount: followers.size });
      if (view !== null && (shownView.current === null || !sameRect(shownView.current, view))) {
        shownView.current = view;
        showRect(view);
      }
    };
    readAwareness();
    awareness.on('update', readAwareness);
    return () => awareness.off('update', readAwareness);
  }, [awareness, followedUserId, me, showRect]);
};
