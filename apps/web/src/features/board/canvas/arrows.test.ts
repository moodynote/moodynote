import { createBoardDoc, ELEMENT_FIELD } from '@moodynote/board-doc';
import type { BoardId, ElementId } from '@moodynote/shared-types';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ARROW_STYLE,
  addArrow,
  anchorHandles,
  anchorPoint,
  arrowEnds,
  arrowPolyline,
  arrowShape,
  isArrowUnder,
  arrowWithin,
  arrowsHolding,
  driftedArrows,
  elementNear,
  elementUnder,
  endUnder,
  isPinned,
  moveArrowBy,
  nearestSide,
  placeArrows,
  readArrow,
  reaimArrow,
  restyleArrow,
  settleArrowBoxes,
  type Arrow,
  type ArrowEnd,
} from './arrows';
import { addNote, moveElement, readElements, rotateElement, type CanvasElement } from './elements';
import { ANCHOR_SIDES, type AnchorSide, type Ends, type Rect } from './geometry';
import { createHistory, holdSteps, releaseSteps } from './history';
import { unrotated } from './rotation';

const BOARD = '11111111-1111-4111-8111-111111111111' as BoardId;

const held = (id: ElementId, side: AnchorSide = 'right'): ArrowEnd => ({
  elementId: id,
  anchor: side,
  point: null,
});

const loose = (id: ElementId): ArrowEnd => ({ elementId: id, anchor: 'auto', point: null });

const free = (x: number, y: number): ArrowEnd => ({
  elementId: null,
  anchor: 'auto',
  point: { x, y },
});

const twoNotes = () => {
  const doc = createBoardDoc(BOARD);
  const left = addNote(doc, { x: 0, y: 0 });
  const right = addNote(doc, { x: 600, y: 0 });
  return { doc, left, right };
};

const board = (doc: ReturnType<typeof createBoardDoc>): CanvasElement[] =>
  placeArrows(readElements(doc));

const find = (elements: readonly CanvasElement[], id: ElementId): CanvasElement => {
  const element = elements.find((entry) => entry.id === id);
  if (element === undefined) throw new Error('that element is not on the board');
  return element;
};

const onlyArrow = (elements: readonly CanvasElement[]): CanvasElement => {
  const element = elements.find((entry) => entry.type === 'arrow');
  if (element === undefined) throw new Error('no arrow on the board');
  return element;
};

const join = (
  doc: ReturnType<typeof createBoardDoc>,
  source: ArrowEnd,
  target: ArrowEnd,
): ElementId | null => addArrow(doc, board(doc), { ...DEFAULT_ARROW_STYLE, source, target });

const straight = (from: { x: number; y: number }, to: { x: number; y: number }): Arrow => ({
  ...DEFAULT_ARROW_STYLE,
  label: null,
  source: free(from.x, from.y),
  target: free(to.x, to.y),
});

const covers = (box: Rect, point: { x: number; y: number }): boolean =>
  point.x >= box.x &&
  point.x <= box.x + box.width &&
  point.y >= box.y &&
  point.y <= box.y + box.height;

describe('placing an arrow', () => {
  it('stores what each end holds, the side it holds it by, and no position for it', () => {
    const { doc, left, right } = twoNotes();
    join(doc, held(left, 'right'), held(right, 'left'));

    const arrow = readArrow(onlyArrow(board(doc)));
    expect(arrow?.source).toMatchObject({ elementId: left, anchor: 'right', point: null });
    expect(arrow?.target).toMatchObject({ elementId: right, anchor: 'left', point: null });
  });

  it('keeps the position of an end that holds nothing', () => {
    const { doc, left } = twoNotes();
    join(doc, held(left), free(900, 400));

    const arrow = readArrow(onlyArrow(board(doc)));
    expect(arrow?.target.elementId).toBeNull();
    expect(arrow?.target.point).toEqual({ x: 900, y: 400 });
  });

  it('joins a card to itself between two different sides', () => {
    const { doc, left } = twoNotes();

    expect(join(doc, held(left, 'right'), held(left, 'top'))).not.toBeNull();
    expect(onlyArrow(board(doc)).ends).not.toBeNull();
  });

  it('refuses both ends on the same side of one card, which is one point twice', () => {
    const { doc, left } = twoNotes();

    expect(join(doc, held(left, 'right'), held(left, 'right'))).toBeNull();
    expect(board(doc).some((element) => element.type === 'arrow')).toBe(false);
  });
});

describe('where an arrow is', () => {
  it('follows what it holds, with nothing written to the arrow', () => {
    const { doc, left, right } = twoNotes();
    join(doc, held(left, 'right'), held(right, 'left'));

    const before = onlyArrow(board(doc));
    const storedX = before.node.get(ELEMENT_FIELD.x);

    moveElement(doc, right, 600, 900);
    const after = onlyArrow(board(doc));

    expect(after.ends?.to.y).toBeGreaterThan(before.ends?.to.y ?? 0);
    expect(after.height).toBeGreaterThan(before.height);
    expect(after.node.get(ELEMENT_FIELD.x)).toBe(storedX);
  });

  it('leaves by the side it was pinned to, wherever the far card ends up', () => {
    const { doc, left, right } = twoNotes();
    join(doc, held(left, 'right'), held(right, 'left'));

    const before = onlyArrow(board(doc)).ends?.from;
    moveElement(doc, right, -900, 0);
    const after = onlyArrow(board(doc)).ends?.from;

    expect(after).toEqual(before);
    expect(after).toEqual(anchorPoint(find(board(doc), left), 'right'));
  });

  it('meets each card just clear of the side it holds', () => {
    const { doc, left, right } = twoNotes();
    join(doc, held(left, 'right'), held(right, 'left'));

    const elements = board(doc);
    const ends = onlyArrow(elements).ends;
    const from = find(elements, left);

    expect(ends?.from.x).toBeGreaterThan(from.x + from.width);
    expect(ends?.from.x).toBeLessThan(from.x + from.width + 20);
    expect(ends?.from.y).toBeCloseTo(from.y + from.height / 2, 5);
  });

  it('is drawn nowhere at all once a card it holds has gone', () => {
    const { doc, left, right } = twoNotes();
    join(doc, held(left), held(right, 'left'));

    const arrow = readArrow(onlyArrow(board(doc)));
    expect(arrow).not.toBeNull();
    expect(arrowEnds(arrow!, new Map())).toBeNull();
  });

  it('is worked out for arrows and left alone for everything else', () => {
    const { doc, left, right } = twoNotes();
    join(doc, held(left), held(right, 'left'));

    const note = find(board(doc), left);
    expect(note.ends).toBeUndefined();
    expect(note.x).toBe(0);
  });
});

describe('an end left dynamic', () => {
  it('takes the side facing the far card, and changes it when that card moves', () => {
    const { doc, left, right } = twoNotes();
    join(doc, loose(left), loose(right));

    expect(onlyArrow(board(doc)).ends?.fromSide).toBe('right');
    moveElement(doc, right, -1200, 0);
    expect(onlyArrow(board(doc)).ends?.fromSide).toBe('left');
  });

  it('aims at the far card', () => {
    const { doc, left, right } = twoNotes();
    join(doc, loose(left), loose(right));

    const elements = board(doc);
    const ends = onlyArrow(elements).ends;
    const from = find(elements, left);

    expect(ends?.from.x).toBeGreaterThan(from.x + from.width);
    expect(ends?.to.x).toBeLessThan(600);
  });

  it('does not cross over itself when the two cards overlap', () => {
    const doc = createBoardDoc(BOARD);
    const first = addNote(doc, { x: 0, y: 0 });
    const second = addNote(doc, { x: 100, y: 50 });
    join(doc, loose(first), loose(second));

    const ends = onlyArrow(board(doc)).ends;
    expect((ends?.to.x ?? 0) - (ends?.from.x ?? 0)).toBeGreaterThan(0);
    expect((ends?.to.y ?? 0) - (ends?.from.y ?? 0)).toBeGreaterThan(0);
  });
});

describe('a rotated card', () => {
  it('holds a connector at its drawn edge', () => {
    const { doc, left, right } = twoNotes();
    join(doc, loose(left), loose(right));
    const straight = onlyArrow(board(doc)).ends;
    rotateElement(doc, left, Math.PI / 2);
    const upright = onlyArrow(board(doc)).ends;

    expect(upright?.fromSide).toBe('right');
    expect(upright?.from.y).toBeCloseTo(straight?.from.y ?? 0, 6);
    expect((straight?.from.x ?? 0) - (upright?.from.x ?? 0)).toBeCloseTo(30, 6);
  });

  it('is found where it is drawn, and not where it was', () => {
    const { doc, left } = twoNotes();
    rotateElement(doc, left, Math.PI / 2);
    const elements = board(doc);

    expect(elementUnder(elements, { x: 110, y: -20 })?.id).toBe(left);
    expect(elementUnder(elements, { x: 10, y: 80 })).toBeNull();
  });

  it('joined to itself keeps the loop outside', () => {
    for (let degrees = -165; degrees <= 180; degrees += 15) {
      for (const from of ANCHOR_SIDES) {
        for (const to of ANCHOR_SIDES) {
          if (from === to) continue;

          const { doc, left } = twoNotes();
          rotateElement(doc, left, (degrees * Math.PI) / 180);
          join(doc, held(left, from), held(left, to));

          const elements = board(doc);
          const arrow = onlyArrow(elements);
          const card = find(elements, left);
          const inside = arrowPolyline(readArrow(arrow)!, arrow.ends!).filter((point) =>
            covers(card, unrotated(card, point)),
          );

          expect(`${degrees} ${from}->${to}: ${inside.length} inside`).toBe(
            `${degrees} ${from}->${to}: 0 inside`,
          );
        }
      }
    }
  });
});

describe('a card joined to itself', () => {
  it('stays outside the card, from any side to any other', () => {
    for (const from of ANCHOR_SIDES) {
      for (const to of ANCHOR_SIDES) {
        if (from === to) continue;

        const { doc, left } = twoNotes();
        join(doc, held(left, from), held(left, to));

        const elements = board(doc);
        const arrow = onlyArrow(elements);
        const card = find(elements, left);
        const parsed = readArrow(arrow);
        const inside = arrowPolyline(parsed!, arrow.ends!).filter((point) => covers(card, point));

        expect(`${from}->${to}: ${inside.length} inside`).toBe(`${from}->${to}: 0 inside`);
      }
    }
  });

  it('is drawn as a loop whatever curvature is set, straight and elbow included', () => {
    const { doc, left } = twoNotes();
    const id = join(doc, held(left, 'right'), held(left, 'top'));
    const curve = onlyArrow(board(doc));

    restyleArrow(doc, id!, { curvature: 'elbow' });
    const elbow = onlyArrow(board(doc));

    expect(arrowShape(readArrow(elbow)!, elbow.ends!).d).toContain('C');
    expect(elbow.width).toBeCloseTo(curve.width, 5);
  });
});

describe('the shape of an arrow', () => {
  const ends: Ends = { from: { x: 0, y: 0 }, to: { x: 300, y: 100 } };

  const bare = (from: { x: number; y: number }, to: { x: number; y: number }): Arrow => ({
    ...straight(from, to),
    arrowheadEnd: 'none',
  });

  it('draws a straight line between the two ends', () => {
    const shape = arrowShape(bare(ends.from, ends.to), ends);

    expect(shape.d).toBe('M0,0 L300,100');
    expect(covers(shape.box, ends.from)).toBe(true);
    expect(covers(shape.box, ends.to)).toBe(true);
  });

  it('leaves and arrives at a different angle from the straight line', () => {
    const curved = arrowShape({ ...straight(ends.from, ends.to), curvature: 'curved' }, ends);
    const line = arrowShape(straight(ends.from, ends.to), ends);

    expect(curved.d).toContain('C');
    expect(Math.abs(curved.end.angle - line.end.angle)).toBeGreaterThan(0.2);
    expect(Math.abs(curved.start.angle - line.start.angle)).toBeGreaterThan(0.2);
  });

  it('makes room for the bow above a line with none', () => {
    const across: Ends = { from: { x: 0, y: 0 }, to: { x: 300, y: 0 } };
    const curved = arrowShape({ ...straight(across.from, across.to), curvature: 'curved' }, across);
    const line = arrowShape(straight(across.from, across.to), across);

    expect(curved.box.height).toBeGreaterThan(line.box.height + 20);
  });

  it('sets off square to the side it leaves by', () => {
    const { doc, left, right } = twoNotes();
    const id = join(doc, held(left, 'top'), held(right, 'left'));
    restyleArrow(doc, id!, { curvature: 'curved' });

    const arrow = onlyArrow(board(doc));
    const run = arrowPolyline(readArrow(arrow)!, arrow.ends!);
    const card = find(board(doc), left);

    expect(run[1]!.y).toBeLessThan(run[0]!.y);
    expect(run.filter((point) => covers(card, point))).toHaveLength(0);
  });

  it('stops the line at the back of a head instead of running to its tip', () => {
    const line = arrowShape(bare(ends.from, ends.to), ends);
    const headed = arrowShape(straight(ends.from, ends.to), ends);

    const finish = (shape: { d: string }) => {
      const last = shape.d.split('L')[1]?.split(',') ?? [];
      return { x: Number(last[0]), y: Number(last[1]) };
    };

    expect(finish(line)).toEqual(ends.to);
    expect(finish({ d: headed.hit })).toEqual(ends.to);
    // A head 13 long less a line 2 wide.
    expect(Math.hypot(finish(headed).x - ends.to.x, finish(headed).y - ends.to.y)).toBeCloseTo(
      11,
      1,
    );
    expect(headed.end.at).toEqual(ends.to);
  });

  it('turns an elbow along the axis it has furthest to travel', () => {
    const arrow = { ...bare(ends.from, ends.to), curvature: 'elbow' as const };
    const wide = arrowShape(arrow, ends);
    const tall = arrowShape(arrow, { from: { x: 0, y: 0 }, to: { x: 100, y: 300 } });

    expect(wide.d).toBe('M0,0 L150,0 L150,100 L300,100');
    expect(tall.d).toBe('M0,0 L0,150 L100,150 L100,300');
  });

  it('points each head away from the line it sits on', () => {
    const shape = arrowShape(straight({ x: 0, y: 0 }, { x: 100, y: 0 }), {
      from: { x: 0, y: 0 },
      to: { x: 100, y: 0 },
    });

    expect(shape.end.angle).toBeCloseTo(0, 5);
    expect(Math.abs(shape.start.angle)).toBeCloseTo(Math.PI, 5);
  });
});

describe('moving an arrow', () => {
  it('moves the ends that hold nothing', () => {
    const { doc, left } = twoNotes();
    join(doc, held(left), free(900, 400));

    moveArrowBy(doc, onlyArrow(board(doc)), 50, -30);

    const arrow = readArrow(onlyArrow(board(doc)));
    expect(arrow?.target.point).toEqual({ x: 950, y: 370 });
    expect(arrow?.source.elementId).toBe(left);
    expect(arrow?.source.point).toBeNull();
  });

  it('does nothing at all to one held at both ends', () => {
    const { doc, left, right } = twoNotes();
    join(doc, held(left), held(right, 'left'));

    const before = onlyArrow(board(doc));
    expect(isPinned(readArrow(before)!)).toBe(true);

    moveArrowBy(doc, before, 100, 100);
    expect(onlyArrow(board(doc)).ends).toEqual(before.ends);
  });
});

describe('re-aiming an arrow', () => {
  it('takes an end to another side of the same card', () => {
    const { doc, left, right } = twoNotes();
    join(doc, held(left, 'right'), held(right, 'left'));

    expect(reaimArrow(doc, onlyArrow(board(doc)), 'source', held(left, 'bottom'))).toBe(true);

    const elements = board(doc);
    expect(readArrow(onlyArrow(elements))?.source.anchor).toBe('bottom');
    expect(onlyArrow(elements).ends?.from).toEqual(anchorPoint(find(elements, left), 'bottom'));
  });

  it('takes an end off a card altogether', () => {
    const { doc, left, right } = twoNotes();
    join(doc, held(left, 'right'), held(right, 'left'));

    expect(reaimArrow(doc, onlyArrow(board(doc)), 'target', free(400, 400))).toBe(true);

    const arrow = readArrow(onlyArrow(board(doc)));
    expect(arrow?.target.elementId).toBeNull();
    expect(arrow?.target.point).toEqual({ x: 400, y: 400 });
  });

  it('refuses the one move that would leave nothing to draw', () => {
    const { doc, left, right } = twoNotes();
    join(doc, held(left, 'right'), held(right, 'left'));

    expect(reaimArrow(doc, onlyArrow(board(doc)), 'target', held(left, 'right'))).toBe(false);
    expect(readArrow(onlyArrow(board(doc)))?.target.elementId).toBe(right);
  });

  it('is one undo step from the press to the release, onto a handle included', () => {
    const { doc, left, right } = twoNotes();
    join(doc, held(left, 'right'), free(400, 400));
    const history = createHistory(doc);
    const arrow = () => onlyArrow(board(doc));

    holdSteps(history);
    reaimArrow(doc, arrow(), 'target', free(450, 380));
    reaimArrow(doc, arrow(), 'target', free(520, 200));
    reaimArrow(doc, arrow(), 'target', { elementId: right, anchor: 'auto', point: null });
    reaimArrow(doc, arrow(), 'target', held(right, 'left'));
    releaseSteps(history);
    reaimArrow(doc, arrow(), 'target', held(right, 'left'));

    expect(history.undoStack).toHaveLength(1);
    history.undo();
    expect(readArrow(arrow())?.target).toEqual({
      elementId: null,
      anchor: 'auto',
      point: { x: 400, y: 400 },
    });
  });

  it('writes nothing for an end that is already where it is asked to go', () => {
    const { doc, left } = twoNotes();
    join(doc, held(left, 'right'), free(400, 400));
    let updates = 0;
    doc.on('update', () => (updates += 1));

    expect(reaimArrow(doc, onlyArrow(board(doc)), 'target', free(400, 400))).toBe(true);
    expect(reaimArrow(doc, onlyArrow(board(doc)), 'source', held(left, 'right'))).toBe(true);
    expect(updates).toBe(0);
  });
});

describe('an arrow and what it holds', () => {
  it('is found by the elements it would be left behind by', () => {
    const { doc, left, right } = twoNotes();
    const other = addNote(doc, { x: 0, y: 900 });
    join(doc, held(left), held(right, 'left'));

    const elements = board(doc);
    expect(arrowsHolding(elements, [left])).toEqual([onlyArrow(elements).id]);
    expect(arrowsHolding(elements, [right])).toEqual([onlyArrow(elements).id]);
    expect(arrowsHolding(elements, [other])).toEqual([]);
  });
});

describe('what an end would hold', () => {
  it('is the handle it landed nearest', () => {
    const doc = createBoardDoc(BOARD);
    const note = addNote(doc, { x: 0, y: 0 });
    const elements = board(doc);
    const top = anchorPoint(find(elements, note), 'top');

    expect(endUnder(elements, { x: top.x + 3, y: top.y + 2 }, 20)).toMatchObject({
      elementId: note,
      anchor: 'top',
    });
  });

  it('is the card under the hand, not another card whose handle is nearer', () => {
    const doc = createBoardDoc(BOARD);
    const aimed = addNote(doc, { x: 0, y: 0 });
    // Its top handle, six units above its border, lands in the middle of the note above.
    addNote(doc, { x: 0, y: 86 });

    const elements = board(doc);
    const card = find(elements, aimed);
    const middle = { x: card.x + card.width / 2, y: card.y + card.height / 2 };

    expect(endUnder(elements, middle, 22)).toMatchObject({ elementId: aimed, anchor: 'auto' });
  });

  it('reaches a handle on a card that is underneath another', () => {
    const doc = createBoardDoc(BOARD);
    const under = addNote(doc, { x: 0, y: 0 });
    addNote(doc, { x: 40, y: 20 });

    const elements = board(doc);
    const left = anchorPoint(find(elements, under), 'left');

    expect(endUnder(elements, left, 20)).toMatchObject({ elementId: under, anchor: 'left' });
  });

  it('holds the card and no side when it landed on the body', () => {
    const doc = createBoardDoc(BOARD);
    const note = addNote(doc, { x: 0, y: 0 });
    const elements = board(doc);
    const card = find(elements, note);

    expect(
      endUnder(elements, { x: card.x + card.width - 4, y: card.y + card.height / 2 }, 5),
    ).toMatchObject({ elementId: note, anchor: 'auto', point: null });
    expect(nearestSide(card, { x: card.x + card.width / 2, y: card.y + 2 })).toBe('top');
  });

  it('holds the card when it landed dead in the middle of it', () => {
    const doc = createBoardDoc(BOARD);
    const note = addNote(doc, { x: 110, y: 340 });
    const elements = board(doc);
    const card = find(elements, note);
    const middle = { x: card.x + card.width / 2, y: card.y + card.height / 2 };

    expect(endUnder(elements, middle, 22)).toMatchObject({ elementId: note, point: null });
  });

  it('is a point of its own when it landed on nothing', () => {
    const doc = createBoardDoc(BOARD);
    addNote(doc, { x: 0, y: 0 });

    expect(endUnder(board(doc), { x: 5000, y: 5000 }, 20)).toEqual({
      elementId: null,
      anchor: 'auto',
      point: { x: 5000, y: 5000 },
    });
  });

  it('gives every card four handles, one clear of each side', () => {
    const doc = createBoardDoc(BOARD);
    const note = addNote(doc, { x: 0, y: 0 });
    const card = find(board(doc), note);

    expect(anchorHandles(card).map(({ side }) => side)).toEqual(['top', 'right', 'bottom', 'left']);
    expect(anchorPoint(card, 'top').y).toBeLessThan(card.y);
    expect(anchorPoint(card, 'bottom').y).toBeGreaterThan(card.y + card.height);
  });

  it('is never another arrow', () => {
    const { doc, left, right } = twoNotes();
    join(doc, held(left, 'right'), held(right, 'left'));

    const arrow = onlyArrow(board(doc));
    const middle = { x: arrow.x + arrow.width / 2, y: arrow.y + arrow.height / 2 };

    expect(elementUnder(board(doc), middle)).toBeNull();
    expect(endUnder(board(doc), middle, 20).elementId).toBeNull();
  });
});

describe('the eraser over an arrow', () => {
  it('takes one it is passing along and leaves one it is only passing near', () => {
    const { doc, left, right } = twoNotes();
    join(doc, held(left, 'right'), held(right, 'left'));

    const arrow = onlyArrow(board(doc));
    const middle = { x: arrow.x + arrow.width / 2, y: arrow.ends?.from.y ?? 0 };

    expect(isArrowUnder(arrow, middle, 10)).toBe(true);
    expect(isArrowUnder(arrow, { x: middle.x, y: middle.y + 200 }, 10)).toBe(false);
  });
});

describe('a marquee over an arrow', () => {
  const COVERAGE = 0.3;

  it('takes one whose line it covers a third of', () => {
    const { doc, left, right } = twoNotes();
    join(doc, held(left, 'right'), held(right, 'left'));

    const arrow = onlyArrow(board(doc));
    const rect = {
      x: arrow.x - 10,
      y: arrow.y - 20,
      width: arrow.width / 2,
      height: arrow.height + 40,
    };

    expect(arrowWithin(arrow, rect, COVERAGE)).toBe(true);
  });

  it('leaves one whose box it is merely inside', () => {
    const doc = createBoardDoc(BOARD);
    const top = addNote(doc, { x: 0, y: 0 });
    const bottom = addNote(doc, { x: 600, y: 600 });
    addArrow(doc, board(doc), {
      ...DEFAULT_ARROW_STYLE,
      source: held(top, 'bottom'),
      target: held(bottom, 'top'),
    });

    const arrow = onlyArrow(board(doc));
    const corner = { x: arrow.x + arrow.width - 60, y: arrow.y + 2, width: 50, height: 50 };

    expect(arrowWithin(arrow, corner, COVERAGE)).toBe(false);
  });

  it('leaves one it only crosses', () => {
    const { doc, left, right } = twoNotes();
    join(doc, held(left, 'right'), held(right, 'left'));

    const arrow = onlyArrow(board(doc));
    const middle = { x: arrow.x + arrow.width / 2, y: arrow.ends?.from.y ?? 0 };
    const sliver = { x: middle.x - 10, y: middle.y - 300, width: 20, height: 600 };

    expect(arrowWithin(arrow, sliver, COVERAGE)).toBe(false);
  });
});

describe('the box an arrow keeps for the projection', () => {
  it('is reported as drifted once a card has moved, and settled when it is written', () => {
    const { doc, left, right } = twoNotes();
    join(doc, held(left, 'right'), held(right, 'left'));

    expect(driftedArrows(board(doc))).toEqual([]);

    moveElement(doc, right, 600, 900);
    const drifted = driftedArrows(board(doc));
    expect(drifted).toHaveLength(1);

    settleArrowBoxes(doc, drifted);
    expect(driftedArrows(board(doc))).toEqual([]);
  });

  it('changes when the shape does, because a curve needs more room than a line', () => {
    const { doc, left, right } = twoNotes();
    join(doc, held(left, 'top'), held(right, 'top'));

    const before = onlyArrow(board(doc)).height;
    restyleArrow(doc, onlyArrow(board(doc)).id, { curvature: 'curved' });

    expect(onlyArrow(board(doc)).height).toBeGreaterThan(before);
  });
});

describe('elementNear', () => {
  it('keeps hold of a card while the hand is out at its handles', () => {
    const { doc, left } = twoNotes();
    const elements = board(doc);
    const card = find(elements, left);
    const atHandle = { x: card.x + card.width + 5, y: card.y + card.height / 2 };

    expect(elementUnder(elements, atHandle)).toBeNull();
    expect(elementNear(elements, atHandle, 12)?.id).toBe(left);
    expect(elementNear(elements, { x: card.x + card.width + 40, y: card.y }, 12)).toBeNull();
  });

  it('lets the card already in hand hold on over a neighbour within reach', () => {
    const doc = createBoardDoc(BOARD);
    const under = addNote(doc, { x: 0, y: 0 });
    const over = addNote(doc, { x: 100, y: 0 });
    const elements = board(doc);
    const point = { x: 105, y: 20 };

    expect(elementNear(elements, point, 12)?.id).toBe(over);
    expect(elementNear(elements, point, 12, under)?.id).toBe(under);
  });
});
