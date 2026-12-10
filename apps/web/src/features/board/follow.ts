import {
  movedMessageSchema,
  presentationMessageSchema,
  type BoardId,
} from '@moodynote/shared-types';
import type { Rect, Size, Viewport } from './canvas/geometry';

export const VIEW_FIELD = 'view';

export const FOLLOWING_FIELD = 'following';

export const BUSY_FOR_MS = 4_000;

export type Presentation = { presenterId: string; boardId: BoardId } | null;

export type Follow =
  | { kind: 'none' }
  | { kind: 'following'; userId: string; startedByPresentation: boolean }
  | { kind: 'paused'; userId: string; startedByPresentation: boolean }
  | { kind: 'invited'; userId: string; boardId: BoardId };

export const NOT_FOLLOWING: Follow = { kind: 'none' };

export type Here = { me: string; boardId: BoardId; busy: boolean; readOnly: boolean };

export type FollowStep = { follow: Follow; goTo: BoardId | null };

const jsonParserFor = <T>(schema: {
  safeParse: (value: unknown) => { success: boolean; data?: T };
}) => {
  return (payload: string): T | null => {
    try {
      const parsed = schema.safeParse(JSON.parse(payload));
      return parsed.success ? (parsed.data ?? null) : null;
    } catch {
      return null;
    }
  };
};

const readPresentation = jsonParserFor<{ presenterId: string | null; boardId: BoardId | null }>(
  presentationMessageSchema,
);

// Undefined for any other message; null when the presentation has ended.
export const presentationIn = (payload: string): Presentation | undefined => {
  const message = readPresentation(payload);
  if (message === null) return undefined;
  return message.presenterId === null || message.boardId === null
    ? null
    : { presenterId: message.presenterId, boardId: message.boardId };
};

const readMoved = jsonParserFor<{ userId: string; boardId: BoardId }>(movedMessageSchema);

export const movedIn = (payload: string): { userId: string; boardId: BoardId } | null => {
  const message = readMoved(payload);
  return message === null ? null : { userId: message.userId, boardId: message.boardId };
};

export const onPresentation = (
  follow: Follow,
  presentation: Presentation,
  here: Here,
  declinedPresenterId: string | null,
): FollowStep => {
  if (presentation === null) {
    const wasStartedByPresentation =
      follow.kind === 'invited' || (follow.kind !== 'none' && follow.startedByPresentation);
    return { follow: wasStartedByPresentation ? NOT_FOLLOWING : follow, goTo: null };
  }

  const { presenterId, boardId } = presentation;
  if (presenterId === here.me) return { follow: NOT_FOLLOWING, goTo: null };

  // A followed presenter is tracked by their moves: a presentation message can lag behind them.
  if (follow.kind === 'following' && follow.userId === presenterId) return { follow, goTo: null };
  if (follow.kind === 'paused' && follow.userId === presenterId) return { follow, goTo: null };
  if (declinedPresenterId === presenterId) return { follow, goTo: null };

  if (boardId === here.boardId && (!here.busy || here.readOnly)) {
    return {
      follow: { kind: 'following', userId: presenterId, startedByPresentation: true },
      goTo: null,
    };
  }
  return { follow: { kind: 'invited', userId: presenterId, boardId }, goTo: null };
};

export type Asked = 'on' | 'off' | null;

// While a request is unanswered, a message that arrives was sent before it and must not undo it.
export const presentingAfter = (
  presenting: boolean,
  asked: Asked,
  presentation: Presentation,
  me: string,
): { presenting: boolean; asked: Asked } => {
  const isMyPresentation = presentation?.presenterId === me;
  if (asked === 'on') return { presenting, asked: isMyPresentation ? null : 'on' };
  if (asked === 'off') return { presenting, asked: isMyPresentation ? 'off' : null };
  return { presenting: isMyPresentation, asked: null };
};

export const onMoved = (
  follow: Follow,
  moved: { userId: string; boardId: BoardId },
  here: Here,
): FollowStep => {
  const goTo =
    follow.kind === 'following' && follow.userId === moved.userId && moved.boardId !== here.boardId
      ? moved.boardId
      : null;
  return { follow, goTo };
};

export const visibleRect = (view: Viewport, size: Size): Rect => ({
  x: -view.x / view.scale,
  y: -view.y / view.scale,
  width: size.width / view.scale,
  height: size.height / view.scale,
});

export const rectOf = (value: unknown): Rect | null => {
  if (value === null || typeof value !== 'object') return null;
  const { x, y, width, height } = value as Record<string, unknown>;
  return [x, y, width, height].every((n) => typeof n === 'number' && Number.isFinite(n)) &&
    (width as number) > 0 &&
    (height as number) > 0
    ? { x: x as number, y: y as number, width: width as number, height: height as number }
    : null;
};

export const sameRect = (a: Rect, b: Rect): boolean =>
  Math.abs(a.x - b.x) < 0.5 &&
  Math.abs(a.y - b.y) < 0.5 &&
  Math.abs(a.width - b.width) < 0.5 &&
  Math.abs(a.height - b.height) < 0.5;
