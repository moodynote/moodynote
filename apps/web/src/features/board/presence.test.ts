import type { ElementId } from '@moodynote/shared-types';
import { describe, expect, it } from 'vitest';
import {
  CURSOR_REST_MS,
  askedColor,
  HAND_HEXES,
  HOLD_STALE_MS,
  cursorOf,
  cursorsOf,
  draftOf,
  draftsOf,
  handColor,
  handOf,
  handPaints,
  handsOf,
  heldByOthers,
  movingCursors,
  outOfReach,
  selectedByOthers,
} from './presence';

const A = 'a' as ElementId;
const B = 'b' as ElementId;

const editor = { id: 'u1', name: 'Ada', color: HAND_HEXES[0], role: 'editor', joinedAt: 1 };
const viewer = { id: 'u2', name: 'Bo', color: HAND_HEXES[1], role: 'viewer', joinedAt: 2 };

describe('what other hands are on', () => {
  it('names the client holding each element, and leaves this client out', () => {
    const held = heldByOthers(
      new Map<number, unknown>([
        [1, { holding: [A] }],
        [2, { holding: [B] }],
      ]),
      2,
    );

    expect(held.get(A)).toBe(1);
    expect(held.has(B)).toBe(false);
  });

  it('gives a tie to the lowest client, the same way on every client', () => {
    const states = new Map<number, unknown>([
      [7, { holding: [A] }],
      [3, { holding: [A] }],
    ]);

    expect(heldByOthers(states, 99).get(A)).toBe(3);
    expect(heldByOthers(states, 3).get(A)).toBe(7);
  });

  it('reads a state that says nothing, or nonsense, as an empty hand', () => {
    const held = heldByOthers(
      new Map<number, unknown>([
        [1, null],
        [2, { user: 'no holding field' }],
        [3, { holding: 'not a list' }],
        [4, { holding: [A, 5, null] }],
      ]),
      0,
    );

    expect([...held.keys()]).toEqual([A]);
  });

  it('lets go of a hold from a client it has not heard from in a while', () => {
    const states = new Map<number, unknown>([
      [1, { holding: [A] }],
      [2, { holding: [B] }],
    ]);
    const now = 100_000;
    const lastHeardAt = new Map([
      [1, now - HOLD_STALE_MS - 1],
      [2, now - 500],
    ]);

    const held = heldByOthers(states, 9, { lastHeardFrom: (id) => lastHeardAt.get(id), now });

    expect(held.has(A)).toBe(false);
    expect(held.get(B)).toBe(2);
  });

  it('ignores a hold from a hand that cannot write, and believes one that did not say', () => {
    const held = heldByOthers(
      new Map<number, unknown>([
        [1, { holding: [A], user: viewer }],
        [2, { holding: [B], user: editor }],
        [3, { holding: [B] }],
      ]),
      9,
    );

    expect(held.has(A)).toBe(false);
    expect(held.get(B)).toBe(2);
  });
});

describe('whether this hand must stay off an element', () => {
  const heldBy = (clientId: number) => new Map<ElementId, number>([[A, clientId]]);

  it('is free when nobody else holds it', () => {
    expect(outOfReach(A, new Map(), [A], 5)).toBe(false);
  });

  it('is out of reach when another hand has it and this one does not', () => {
    expect(outOfReach(A, heldBy(3), [], 5)).toBe(true);
  });

  it('settles two hands on one element by the lower client id', () => {
    expect(outOfReach(A, heldBy(9), [A], 5)).toBe(false);
    expect(outOfReach(A, heldBy(3), [A], 5)).toBe(true);
    expect(outOfReach(A, heldBy(3), [A], null)).toBe(true);
  });
});

describe('what others have selected', () => {
  it('lists every other client on each element, lowest first, and a viewer among them', () => {
    const chosen = selectedByOthers(
      new Map<number, unknown>([
        [8, { selection: [A, B], user: viewer }],
        [2, { selection: [A] }],
        [5, { selection: [B] }],
      ]),
      5,
    );

    expect(chosen.get(A)).toEqual([2, 8]);
    expect(chosen.get(B)).toEqual([8]);
  });

  it('forgets a selection from a client that has gone quiet', () => {
    const now = 50_000;
    const chosen = selectedByOthers(new Map<number, unknown>([[1, { selection: [A] }]]), 9, {
      lastHeardFrom: () => now - HOLD_STALE_MS - 1,
      now,
    });

    expect(chosen.size).toBe(0);
  });
});

describe('who is behind a hand', () => {
  it('reads a name, a colour and a role, and drops a role it does not know', () => {
    expect(handOf({ user: editor })).toEqual(editor);
    expect(handOf({ user: { ...editor, role: 'emperor' } })).toEqual({ ...editor, role: null });
  });

  it('is nobody when the state says nothing usable', () => {
    expect(handOf(null)).toBeNull();
    expect(handOf({ user: 'Ada' })).toBeNull();
    expect(handOf({ user: { id: 'u1', name: 42, color: '#000' } })).toBeNull();
  });

  it('collects the hands of the other clients that said who they are', () => {
    const hands = handsOf(
      new Map<number, unknown>([
        [1, { user: editor }],
        [2, { holding: [] }],
        [3, { user: viewer }],
      ]),
      3,
    );

    expect([...hands.keys()]).toEqual([1]);
    expect(hands.get(1)?.name).toBe('Ada');
  });
});

describe('the colour a user wears', () => {
  it('is one of the hand colours, and the same for the same person every time', () => {
    const color = handColor('7f9c0f1e-1b3a-4a9e-9d2a-0d5e6f7a8b9c');

    expect(HAND_HEXES).toContain(color);
    expect(handColor('7f9c0f1e-1b3a-4a9e-9d2a-0d5e6f7a8b9c')).toBe(color);
  });

  it('spreads a handful of ids over more than one colour', () => {
    const worn = new Set(
      Array.from({ length: 24 }, (_, index) =>
        handColor(`0000000${index.toString(16)}-0000-4000-8000-000000000000`.slice(-36)),
      ),
    );

    expect(worn.size).toBeGreaterThan(2);
  });
});

describe('the colour each person wears on a board', () => {
  const [red, , orange, bronze, green] = HAND_HEXES;
  const clientState = (id: string, color: string | undefined, joinedAt?: number) => ({
    user: { id, name: id, color, role: 'editor', joinedAt },
  });
  const boardStates = (...states: object[]) =>
    new Map(states.map((state, index) => [index + 1, state]));

  it('is the colour asked for, for whoever arrived first with it', () => {
    const paints = handPaints(
      boardStates(clientState('ada', orange, 1), clientState('bo', orange, 2)),
    );

    expect(paints.get('ada')).toBe(orange);
    expect(paints.get('bo')).toBe(bronze);
  });

  it('goes back to whoever asked for it once the one wearing it leaves, down the line', () => {
    const ada = clientState('ada', orange, 1);
    const bo = clientState('bo', orange, 2);
    const cy = clientState('cy', bronze, 3);

    const before = handPaints(boardStates(ada, bo, cy));
    expect([before.get('bo'), before.get('cy')]).toEqual([bronze, green]);

    const after = handPaints(boardStates(bo, cy));
    expect([after.get('bo'), after.get('cy')]).toEqual([orange, bronze]);
  });

  it('is one colour for one person in two tabs, arrived with the earlier one', () => {
    const paints = handPaints(
      boardStates(
        clientState('ada', red, 5),
        clientState('bo', red, 3),
        clientState('ada', red, 1),
      ),
    );

    expect(paints.get('ada')).toBe(red);
    expect(paints.get('bo')).not.toBe(red);
    expect(paints.size).toBe(2);
  });

  it('puts a client that never said when it arrived behind every one that did', () => {
    const paints = handPaints(boardStates(clientState('old', red), clientState('new', red, 9)));

    expect(paints.get('new')).toBe(red);
    expect(paints.get('old')).not.toBe(red);
  });

  it('never repeats a colour, however many are on the board', () => {
    const crowd = Array.from({ length: 15 }, (_, index) =>
      clientState(`p${String(index)}`, red, index),
    );
    const worn = [...handPaints(boardStates(...crowd)).values()];

    expect(new Set(worn).size).toBe(15);
    expect(worn.slice(0, 12).every((paint) => HAND_HEXES.includes(paint))).toBe(true);
    expect(worn.slice(12).every((paint) => paint.startsWith('oklch('))).toBe(true);
  });

  it('comes out the same whatever order the states arrive in', () => {
    const states = [
      clientState('ada', red, 1),
      clientState('bo', red, 2),
      clientState('cy', red, 2),
    ];

    expect([...handPaints(boardStates(...states))].sort()).toEqual(
      [...handPaints(boardStates(...[...states].reverse()))].sort(),
    );
  });

  it('takes a colour asked for over the wire only if it is one of the twelve', () => {
    const paints = handPaints(boardStates(clientState('ada', 'url(evil)', 1)));

    expect(paints.get('ada')).toBe(handColor('ada'));
  });

  it('is what the other hands are drawn in', () => {
    const states = boardStates(clientState('ada', orange, 1), clientState('bo', orange, 2));

    expect(handsOf(states, 1, handPaints(states)).get(2)?.color).toBe(bronze);
  });

  it('starts from the one named on the account, or the one the id gives', () => {
    expect(askedColor({ id: 'ada', handColor: 'sky' })).toBe('#16a4b5');
    expect(askedColor({ id: 'ada', handColor: null })).toBe(handColor('ada'));
  });
});

describe('where the other pointers are', () => {
  it('reads a point on the board, and nothing from a pointer that is off it or says nonsense', () => {
    expect(cursorOf({ cursor: { x: 10, y: 20 } })).toEqual({ x: 10, y: 20 });
    expect(cursorOf({ cursor: null })).toBeNull();
    expect(cursorOf({ cursor: { x: 'ten', y: 20 } })).toBeNull();
    expect(cursorOf({ cursor: { x: Number.NaN, y: 20 } })).toBeNull();
    expect(cursorOf({})).toBeNull();
  });

  it('stamps a pointer with when it was seen to move, and keeps the stamp while it rests', () => {
    const first = cursorsOf(
      new Map<number, unknown>([
        [1, { cursor: { x: 1, y: 1 } }],
        [2, { cursor: { x: 5, y: 5 } }],
        [3, { cursor: null }],
        [9, { cursor: { x: 0, y: 0 } }],
      ]),
      9,
      new Map(),
      1_000,
    );
    expect([...first.keys()]).toEqual([1, 2]);
    expect(first.get(1)).toEqual({ cursor: { x: 1, y: 1 }, movedAt: 1_000 });

    const second = cursorsOf(
      new Map<number, unknown>([
        [1, { cursor: { x: 1, y: 1 } }],
        [2, { cursor: { x: 6, y: 5 } }],
      ]),
      9,
      first,
      2_000,
    );
    expect(second.get(1)).toEqual({ cursor: { x: 1, y: 1 }, movedAt: 1_000 });
    expect(second.get(2)).toEqual({ cursor: { x: 6, y: 5 }, movedAt: 2_000 });
  });

  it('draws only the pointers that moved lately', () => {
    const now = 10_000;
    const cursors = new Map([
      [1, { cursor: { x: 1, y: 1 }, movedAt: now - CURSOR_REST_MS - 1 }],
      [2, { cursor: { x: 2, y: 2 }, movedAt: now - CURSOR_REST_MS }],
      [3, { cursor: { x: 3, y: 3 }, movedAt: now }],
    ]);

    expect([...movingCursors(cursors, now).keys()]).toEqual([2, 3]);
  });

  it('knows a hand holding the board, and keeps drawing it while it holds the same point', () => {
    expect(cursorOf({ cursor: { x: 10, y: 20, grab: true } })).toEqual({
      x: 10,
      y: 20,
      grab: true,
    });
    expect(cursorOf({ cursor: { x: 10, y: 20, grab: 'yes' } })).toEqual({ x: 10, y: 20 });

    const resting = cursorsOf(new Map([[1, { cursor: { x: 1, y: 1 } }]]), 9, new Map(), 1_000);
    const held = cursorsOf(
      new Map([[1, { cursor: { x: 1, y: 1, grab: true } }]]),
      9,
      resting,
      2_000,
    );
    expect(held.get(1)).toEqual({ cursor: { x: 1, y: 1, grab: true }, movedAt: 2_000 });

    const later = 2_000 + CURSOR_REST_MS + 1;
    expect([...movingCursors(held, later).keys()]).toEqual([1]);
    expect([...movingCursors(resting, later).keys()]).toEqual([]);
  });
});

describe('what connectors are being dragged out', () => {
  // A real UUID: the draft is validated with the document's own schema.
  const drafting = {
    sourceElementId: '0190f7a2-6c3e-7c1d-9a2b-3f4e5d6c7b8a',
    targetElementId: null,
    sourceAnchor: 'auto',
    targetAnchor: 'auto',
    sourcePoint: null,
    targetPoint: { x: 300, y: 120 },
    curvature: 'straight',
    lineStyle: 'solid',
    arrowheadStart: 'none',
    arrowheadEnd: 'arrow',
    color: '#2c6bc4',
  };

  it('reads a draft with the fields the arrow will have, and refuses one that is not', () => {
    expect(draftOf({ drafting })).toEqual(drafting);
    expect(draftOf({ drafting: null })).toBeNull();
    expect(draftOf({ drafting: { ...drafting, curvature: 'wiggly' } })).toBeNull();
    expect(draftOf({ drafting: { ...drafting, color: 'blue' } })).toBeNull();
    expect(draftOf({})).toBeNull();
  });

  it('collects the drafts of the other clients, and leaves this one out', () => {
    const drafts = draftsOf(
      new Map<number, unknown>([
        [1, { drafting }],
        [2, { drafting: null }],
        [7, { drafting }],
      ]),
      7,
    );

    expect([...drafts.keys()]).toEqual([1]);
    expect(drafts.get(1)?.targetPoint).toEqual({ x: 300, y: 120 });
  });
});
