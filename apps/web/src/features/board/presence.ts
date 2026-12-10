import {
  HAND_COLORS,
  arrowDataSchema,
  hasWorkspaceRole,
  workspaceRoleSchema,
  type ElementId,
  type HandColorName,
  type WorkspaceRole,
} from '@moodynote/shared-types';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Awareness } from 'y-protocols/awareness';
import type { z } from 'zod';
import { LASER_FIELD, type LaserWire } from './laser';

export const HOLDING_FIELD = 'holding';
export const SELECTION_FIELD = 'selection';
export const USER_FIELD = 'user';
export const CURSOR_FIELD = 'cursor';
export const DRAFT_FIELD = 'drafting';

export const CURSOR_REST_MS = 5_000;

// Awareness alone forgets a silent client only after 30 seconds, too late for a hold.
export const HOLD_HEARTBEAT_MS = 2_000;
export const HOLD_STALE_MS = 6_000;

export type Hand = {
  id: string;
  name: string;
  color: string;
  // Null when the client did not say, which counts as able to write.
  role: WorkspaceRole | null;
  // Epoch milliseconds by the client's own clock; null when the client did not say.
  joinedAt: number | null;
};

export const HAND_HEXES: readonly string[] = HAND_COLORS.map((entry) => entry.hex);

const FNV_OFFSET_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

export const handColor = (userId: string): string => {
  let hash = FNV_OFFSET_BASIS;
  for (const char of userId) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, FNV_PRIME) >>> 0;
  }
  return HAND_HEXES[hash % HAND_HEXES.length] ?? HAND_HEXES[0] ?? '#000000';
};

export const askedColor = (user: { id: string; handColor: HandColorName | null }): string =>
  HAND_COLORS.find((entry) => entry.name === user.handColor)?.hex ?? handColor(user.id);

const GOLDEN_ANGLE_DEGREES = 137.508;

const generatedColor = (index: number): string =>
  `oklch(0.56 0.13 ${String(Math.round((index * GOLDEN_ANGLE_DEGREES + 10) % 360))})`;

const asRecord = (state: unknown): Record<string, unknown> | null =>
  typeof state === 'object' && state !== null ? (state as Record<string, unknown>) : null;

const idsOf = (state: unknown, field: string): readonly ElementId[] => {
  const ids = asRecord(state)?.[field];
  return Array.isArray(ids) ? ids.filter((id): id is ElementId => typeof id === 'string') : [];
};

export const handOf = (state: unknown): Hand | null => {
  const user = asRecord(asRecord(state)?.[USER_FIELD]);
  if (user === null) return null;
  const { id, name, color, role, joinedAt } = user;
  if (typeof id !== 'string' || typeof name !== 'string' || typeof color !== 'string') return null;
  const parsedRole = workspaceRoleSchema.safeParse(role);
  return {
    id,
    name,
    color,
    role: parsedRole.success ? parsedRole.data : null,
    joinedAt: typeof joinedAt === 'number' && Number.isFinite(joinedAt) ? joinedAt : null,
  };
};

// Every client must reach the same result from the same states.
export const handPaints = (states: ReadonlyMap<number, unknown>): ReadonlyMap<string, string> => {
  const people = new Map<string, { asked: string; joinedAt: number }>();
  for (const state of states.values()) {
    const hand = handOf(state);
    if (hand === null) continue;
    const joinedAt = hand.joinedAt ?? Number.POSITIVE_INFINITY;
    const asked = HAND_HEXES.includes(hand.color) ? hand.color : handColor(hand.id);
    const known = people.get(hand.id);
    if (known === undefined || joinedAt < known.joinedAt) people.set(hand.id, { asked, joinedAt });
  }

  // Infinity minus Infinity is NaN, which falls through to the id comparison like a tie.
  const arrivalOrder = [...people].sort(
    ([firstId, first], [secondId, second]) =>
      first.joinedAt - second.joinedAt || (firstId < secondId ? -1 : firstId > secondId ? 1 : 0),
  );

  const wornColors = new Set<string>();
  const paints = new Map<string, string>();
  let generatedCount = 0;
  for (const [id, { asked }] of arrivalOrder) {
    let paint: string | undefined = asked;
    if (wornColors.has(asked)) {
      const askedIndex = HAND_HEXES.indexOf(asked);
      paint = undefined;
      for (let step = 1; step <= HAND_HEXES.length && paint === undefined; step += 1) {
        const candidate = HAND_HEXES[(askedIndex + step) % HAND_HEXES.length];
        if (candidate !== undefined && !wornColors.has(candidate)) paint = candidate;
      }
      while (paint === undefined || wornColors.has(paint)) {
        paint = generatedColor(generatedCount);
        generatedCount += 1;
      }
    }
    wornColors.add(paint);
    paints.set(id, paint);
  }
  return paints;
};

const canWrite = (hand: Hand | null): boolean =>
  hand?.role == null || hasWorkspaceRole(hand.role, 'editor');

export type HeldOptions = {
  // Epoch milliseconds; undefined means never heard from.
  lastHeardFrom?: (clientId: number) => number | undefined;
  now?: number;
};

const otherClientStates = function* (
  states: ReadonlyMap<number, unknown>,
  localClientId: number,
  { lastHeardFrom, now = Date.now() }: HeldOptions,
): Generator<[number, unknown]> {
  for (const [clientId, state] of states) {
    if (clientId === localClientId) continue;
    const heard = lastHeardFrom?.(clientId);
    if (heard !== undefined && now - heard > HOLD_STALE_MS) continue;
    yield [clientId, state];
  }
};

export const heldByOthers = (
  states: ReadonlyMap<number, unknown>,
  localClientId: number,
  options: HeldOptions = {},
): ReadonlyMap<ElementId, number> => {
  const held = new Map<ElementId, number>();
  for (const [clientId, state] of otherClientStates(states, localClientId, options)) {
    if (!canWrite(handOf(state))) continue;
    for (const id of idsOf(state, HOLDING_FIELD)) {
      const holder = held.get(id);
      if (holder === undefined || clientId < holder) held.set(id, clientId);
    }
  }
  return held;
};

export const selectedByOthers = (
  states: ReadonlyMap<number, unknown>,
  localClientId: number,
  options: HeldOptions = {},
): ReadonlyMap<ElementId, readonly number[]> => {
  const chosen = new Map<ElementId, number[]>();
  for (const [clientId, state] of otherClientStates(states, localClientId, options)) {
    for (const id of idsOf(state, SELECTION_FIELD)) {
      const already = chosen.get(id);
      if (already === undefined) chosen.set(id, [clientId]);
      else already.push(clientId);
    }
  }
  for (const clients of chosen.values()) clients.sort((a, b) => a - b);
  return chosen;
};

export const handsOf = (
  states: ReadonlyMap<number, unknown>,
  localClientId: number,
  paints: ReadonlyMap<string, string> = new Map(),
): ReadonlyMap<number, Hand> => {
  const hands = new Map<number, Hand>();
  for (const [clientId, state] of otherClientStates(states, localClientId, {})) {
    const hand = handOf(state);
    if (hand !== null) hands.set(clientId, { ...hand, color: paints.get(hand.id) ?? hand.color });
  }
  return hands;
};

export type Cursor = { x: number; y: number; grab?: true };

export const cursorOf = (state: unknown): Cursor | null => {
  const cursor = asRecord(asRecord(state)?.[CURSOR_FIELD]);
  if (cursor === null) return null;
  const { x, y, grab } = cursor;
  if (
    typeof x !== 'number' ||
    typeof y !== 'number' ||
    !Number.isFinite(x) ||
    !Number.isFinite(y)
  ) {
    return null;
  }
  return grab === true ? { x, y, grab } : { x, y };
};

export type SeenCursor = { cursor: Cursor; movedAt: number };

// Movement is judged from what this client saw: awareness renews each state every 15 seconds.
export const cursorsOf = (
  states: ReadonlyMap<number, unknown>,
  localClientId: number,
  previous: ReadonlyMap<number, SeenCursor>,
  now: number,
): ReadonlyMap<number, SeenCursor> => {
  const cursors = new Map<number, SeenCursor>();
  for (const [clientId, state] of otherClientStates(states, localClientId, {})) {
    const cursor = cursorOf(state);
    if (cursor === null) continue;
    const before = previous.get(clientId);
    const hasNotMoved =
      before?.cursor.x === cursor.x &&
      before.cursor.y === cursor.y &&
      before.cursor.grab === cursor.grab;
    cursors.set(clientId, hasNotMoved && before !== undefined ? before : { cursor, movedAt: now });
  }
  return cursors;
};

export const movingCursors = (
  cursors: ReadonlyMap<number, SeenCursor>,
  now: number,
): ReadonlyMap<number, SeenCursor> => {
  const moving = new Map<number, SeenCursor>();
  for (const [clientId, seen] of cursors) {
    if (seen.cursor.grab === true || now - seen.movedAt <= CURSOR_REST_MS)
      moving.set(clientId, seen);
  }
  return moving;
};

const draftingSchema = arrowDataSchema.omit({ label: true });
export type Drafting = z.infer<typeof draftingSchema>;

export const draftOf = (state: unknown): Drafting | null => {
  const parsed = draftingSchema.safeParse(asRecord(state)?.[DRAFT_FIELD]);
  return parsed.success ? parsed.data : null;
};

export const draftsOf = (
  states: ReadonlyMap<number, unknown>,
  localClientId: number,
): ReadonlyMap<number, Drafting> => {
  const drafts = new Map<number, Drafting>();
  for (const [clientId, state] of otherClientStates(states, localClientId, {})) {
    const draft = draftOf(state);
    if (draft !== null) drafts.set(clientId, draft);
  }
  return drafts;
};

const sameMap = <K, V>(
  a: ReadonlyMap<K, V>,
  b: ReadonlyMap<K, V>,
  same: (x: V, y: V) => boolean,
): boolean => {
  if (a === b) return true;
  if (a.size !== b.size) return false;
  for (const [key, value] of a) {
    const other = b.get(key);
    if (other === undefined || !same(value, other)) return false;
  }
  return true;
};

const sameHand = (a: Hand, b: Hand): boolean =>
  a.id === b.id &&
  a.name === b.name &&
  a.color === b.color &&
  a.role === b.role &&
  a.joinedAt === b.joinedAt;
const sameSeen = (a: SeenCursor, b: SeenCursor): boolean =>
  a.cursor.x === b.cursor.x && a.cursor.y === b.cursor.y && a.movedAt === b.movedAt;
const sameClients = (a: readonly number[], b: readonly number[]): boolean =>
  a.length === b.length && a.every((id, index) => id === b[index]);
const sameCursor = (a: Cursor, b: Cursor): boolean =>
  a.x === b.x && a.y === b.y && a.grab === b.grab;
const sameDraft = (a: Drafting, b: Drafting): boolean => JSON.stringify(a) === JSON.stringify(b);
const sameLaser = (a: LaserWire, b: LaserWire): boolean => a.stroke === b.stroke && a.seq === b.seq;

export const useFramedField = <T>(
  awareness: Awareness | null,
  field: string,
  same: (a: T, b: T) => boolean,
): ((value: T | null) => void) => {
  const pending = useRef<{ value: T | null; frame: number | null }>({ value: null, frame: null });
  const sent = useRef<T | null>(null);

  useEffect(
    () => () => {
      if (pending.current.frame !== null) window.cancelAnimationFrame(pending.current.frame);
      pending.current = { value: null, frame: null };
      sent.current = null;
    },
    [awareness],
  );

  return useCallback(
    (value: T | null) => {
      if (awareness === null) return;
      pending.current.value = value;
      if (pending.current.frame !== null) return;
      pending.current.frame = window.requestAnimationFrame(() => {
        pending.current.frame = null;
        const next = pending.current.value;
        const last = sent.current;
        if (next === last || (next !== null && last !== null && same(next, last))) return;
        sent.current = next;
        awareness.setLocalStateField(field, next);
      });
    },
    [awareness, field, same],
  );
};

export const outOfReach = (
  id: ElementId,
  held: ReadonlyMap<ElementId, number>,
  holding: readonly ElementId[],
  clientId: number | null,
): boolean => {
  const holder = held.get(id);
  if (holder === undefined) return false;
  return !(holding.includes(id) && clientId !== null && clientId < holder);
};

export const HOLD_SHOW_DELAY_MS = 150;

export const useHoldSettled = (held: boolean): boolean => {
  const [shown, setShown] = useState(held);

  useEffect(() => {
    if (!held) {
      setShown(false);
      return undefined;
    }
    const timer = window.setTimeout(() => setShown(true), HOLD_SHOW_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [held]);

  return shown;
};

export const useHoldsSettled = (held: ReadonlyMap<ElementId, unknown>): ReadonlySet<ElementId> => {
  const [settled, setSettled] = useState<ReadonlySet<ElementId>>(() => new Set());
  const timers = useRef(new Map<ElementId, number>());

  useEffect(() => {
    for (const [id, timer] of timers.current) {
      if (held.has(id)) continue;
      window.clearTimeout(timer);
      timers.current.delete(id);
    }
    setSettled((previous) => {
      const kept = new Set([...previous].filter((id) => held.has(id)));
      return kept.size === previous.size ? previous : kept;
    });
    for (const id of held.keys()) {
      if (timers.current.has(id)) continue;
      timers.current.set(
        id,
        window.setTimeout(() => {
          timers.current.delete(id);
          setSettled((previous) => (previous.has(id) ? previous : new Set(previous).add(id)));
        }, HOLD_SHOW_DELAY_MS),
      );
    }
  }, [held]);

  useEffect(
    () => () => {
      for (const timer of timers.current.values()) window.clearTimeout(timer);
      timers.current.clear();
    },
    [],
  );

  return settled;
};

const NO_HOLDS: ReadonlyMap<ElementId, number> = new Map();
const NO_SELECTIONS: ReadonlyMap<ElementId, readonly number[]> = new Map();
const NO_HANDS: ReadonlyMap<number, Hand> = new Map();
const NO_CURSORS: ReadonlyMap<number, SeenCursor> = new Map();
const NO_DRAFTS: ReadonlyMap<number, Drafting> = new Map();

export type Presence = {
  held: ReadonlyMap<ElementId, number>;
  selectedBy: ReadonlyMap<ElementId, readonly number[]>;
  hands: ReadonlyMap<number, Hand>;
  cursors: ReadonlyMap<number, SeenCursor>;
  drafts: ReadonlyMap<number, Drafting>;
  // Null until this client's own state is in awareness.
  ownPaint: string | null;
  clientId: number | null;
  publishHolding: (ids: readonly ElementId[]) => void;
  publishSelection: (ids: readonly ElementId[]) => void;
  publishCursor: (at: Cursor | null) => void;
  publishDraft: (draft: Drafting | null) => void;
  publishLaser: (laser: LaserWire | null) => void;
};

const sameIds = (a: readonly ElementId[], b: readonly ElementId[]): boolean =>
  a.length === b.length && a.every((id, index) => id === b[index]);

export const usePresence = (awareness: Awareness | null, me: Hand | null): Presence => {
  const [held, setHeld] = useState<ReadonlyMap<ElementId, number>>(NO_HOLDS);
  const [selectedBy, setChosen] =
    useState<ReadonlyMap<ElementId, readonly number[]>>(NO_SELECTIONS);
  const [hands, setHands] = useState<ReadonlyMap<number, Hand>>(NO_HANDS);
  const [cursors, setCursors] = useState<ReadonlyMap<number, SeenCursor>>(NO_CURSORS);
  const [drafts, setDrafts] = useState<ReadonlyMap<number, Drafting>>(NO_DRAFTS);
  const [ownPaint, setPaint] = useState<string | null>(null);
  const holding = useRef<readonly ElementId[]>([]);
  const selection = useRef<readonly ElementId[]>([]);
  const seenCursors = useRef<ReadonlyMap<number, SeenCursor>>(NO_CURSORS);
  const publishCursor = useFramedField<Cursor>(awareness, CURSOR_FIELD, sameCursor);
  const publishDraft = useFramedField<Drafting>(awareness, DRAFT_FIELD, sameDraft);
  const publishLaser = useFramedField<LaserWire>(awareness, LASER_FIELD, sameLaser);

  useEffect(() => {
    if (awareness === null) {
      setHeld(NO_HOLDS);
      setChosen(NO_SELECTIONS);
      setHands(NO_HANDS);
      setCursors(NO_CURSORS);
      setDrafts(NO_DRAFTS);
      setPaint(null);
      seenCursors.current = NO_CURSORS;
      return undefined;
    }

    const readAwareness = () => {
      const states = awareness.getStates();
      const now = Date.now();
      const options: HeldOptions = {
        lastHeardFrom: (clientId) => awareness.meta.get(clientId)?.lastUpdated,
        now,
      };
      const nextHeld = heldByOthers(states, awareness.clientID, options);
      const nextChosen = selectedByOthers(states, awareness.clientID, options);
      // This client included: its own arrival decides what the others may wear.
      const paints = handPaints(states);
      const nextHands = handsOf(states, awareness.clientID, paints);
      const ownHand = handOf(states.get(awareness.clientID));
      const nextPaint = ownHand === null ? null : (paints.get(ownHand.id) ?? null);
      seenCursors.current = cursorsOf(states, awareness.clientID, seenCursors.current, now);
      const nextCursors = movingCursors(seenCursors.current, now);
      const nextDrafts = draftsOf(states, awareness.clientID);
      setDrafts((previous) => (sameMap(previous, nextDrafts, sameDraft) ? previous : nextDrafts));
      setHeld((previous) => (sameMap(previous, nextHeld, (a, b) => a === b) ? previous : nextHeld));
      setChosen((previous) => (sameMap(previous, nextChosen, sameClients) ? previous : nextChosen));
      setHands((previous) => (sameMap(previous, nextHands, sameHand) ? previous : nextHands));
      setCursors((previous) => (sameMap(previous, nextCursors, sameSeen) ? previous : nextCursors));
      setPaint(nextPaint);
    };
    readAwareness();
    // Awareness reports a repeated heartbeat state as an 'update' but not as a 'change'.
    awareness.on('update', readAwareness);
    const expiry = window.setInterval(readAwareness, HOLD_HEARTBEAT_MS);

    const heartbeat = window.setInterval(() => {
      if (holding.current.length > 0) {
        awareness.setLocalStateField(HOLDING_FIELD, [...holding.current]);
      }
      if (selection.current.length > 0) {
        awareness.setLocalStateField(SELECTION_FIELD, [...selection.current]);
      }
    }, HOLD_HEARTBEAT_MS);

    return () => {
      awareness.off('update', readAwareness);
      window.clearInterval(expiry);
      window.clearInterval(heartbeat);
    };
  }, [awareness]);

  useEffect(() => {
    if (awareness === null) return;
    awareness.setLocalStateField(USER_FIELD, me === null ? null : { ...me });
  }, [awareness, me]);

  const publishHolding = useCallback(
    (ids: readonly ElementId[]) => {
      const current = holding.current;
      holding.current = ids;
      if (awareness === null || sameIds(current, ids)) return;
      awareness.setLocalStateField(HOLDING_FIELD, [...ids]);
    },
    [awareness],
  );

  const publishSelection = useCallback(
    (ids: readonly ElementId[]) => {
      const current = selection.current;
      selection.current = ids;
      if (awareness === null || sameIds(current, ids)) return;
      awareness.setLocalStateField(SELECTION_FIELD, [...ids]);
    },
    [awareness],
  );

  return {
    held,
    selectedBy,
    hands,
    cursors,
    drafts,
    ownPaint,
    clientId: awareness?.clientID ?? null,
    publishHolding,
    publishSelection,
    publishCursor,
    publishDraft,
    publishLaser,
  };
};
