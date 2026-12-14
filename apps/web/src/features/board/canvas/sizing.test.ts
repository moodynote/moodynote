import { createBoardDoc } from '@moodynote/board-doc';
import {
  newAssetId,
  newBoardId,
  type Board,
  type BoardId,
  type ElementType,
} from '@moodynote/shared-types';
import { describe, expect, it } from 'vitest';
import type * as Y from 'yjs';
import { placeContainer } from './containers';
import {
  addImage,
  addLink,
  addNote,
  naturalSize,
  readElements,
  type CanvasElement,
} from './elements';
import {
  CONTAINER_SIZE,
  clampSize,
  growthToFit,
  isResizable,
  LINK_SIZE,
  MIN_ELEMENT_SIDE,
  sizingPolicy,
  startResize,
  STICKER_MIN_SIZE,
  stepResize,
} from './sizing';

const board = () => createBoardDoc(newBoardId());

const only = (doc: Y.Doc): CanvasElement => {
  const elements = readElements(doc);
  if (elements.length !== 1) throw new Error(`expected one element, found ${elements.length}`);
  return elements[0]!;
};

const policyOf = (element: CanvasElement) => sizingPolicy(element.type, naturalSize(element));

const childBoard = (id: BoardId): Board =>
  ({ id, title: 'Characters', parentBoardId: null }) as unknown as Board;

describe('sizingPolicy', () => {
  it('gives a note its content as the floor', () => {
    const doc = board();
    addNote(doc, { x: 0, y: 0 });

    expect(policyOf(only(doc))).toEqual({ kind: 'content' });
  });

  it('gives an image the ratio of its own pixels', () => {
    const doc = board();
    addImage(doc, { x: 0, y: 0 }, newAssetId(), { width: 4000, height: 2000 });

    expect(policyOf(only(doc))).toEqual({ kind: 'aspect', ratio: 2 });
  });

  it('falls back to content while an image has no dimensions yet', () => {
    const doc = board();
    addImage(doc, { x: 0, y: 0 }, null, null);

    expect(policyOf(only(doc))).toEqual({ kind: 'content' });
  });

  it('gives a link card the proportions it is laid out at', () => {
    const doc = board();
    addLink(doc, { x: 0, y: 0 }, 'https://example.com');

    const policy = policyOf(only(doc));
    expect(policy.kind).toBe('aspect');
    expect(policy.kind === 'aspect' && policy.ratio).toBeCloseTo(
      LINK_SIZE.width / LINK_SIZE.height,
      5,
    );
  });

  it('gives a Container one fixed size', () => {
    const doc = board();
    placeContainer(doc, childBoard(newBoardId()), { x: 0, y: 0 });

    expect(policyOf(only(doc))).toEqual({ kind: 'fixed', size: CONTAINER_SIZE });
  });

  it('treats a type it has never heard of as content-bound', () => {
    expect(sizingPolicy('frame', null)).toEqual({ kind: 'content' });
    expect(sizingPolicy('hologram' as ElementType, null)).toEqual({ kind: 'content' });
  });

  it('keeps a sticker square, and never smaller than it can be read at', () => {
    const policy = sizingPolicy('sticker', null);
    expect(policy).toEqual({ kind: 'aspect', ratio: 1, floor: STICKER_MIN_SIZE });
    expect(clampSize(policy, { width: 200, height: 120 })).toEqual({ width: 160, height: 160 });
    expect(clampSize(policy, { width: 4, height: 4 })).toEqual(STICKER_MIN_SIZE);
  });

  it('keeps a stamped word in the shape of its frame', () => {
    const policy = sizingPolicy('sticker', { width: 120, height: 60 });
    expect(clampSize(policy, { width: 4, height: 4 })).toEqual({ width: 64, height: 32 });
  });

  it('gives a drawing no say in its own size', () => {
    expect(sizingPolicy('drawing', null)).toEqual({ kind: 'intrinsic' });
  });

  it('gives an arrow none either, its box being wherever its two ends are', () => {
    expect(sizingPolicy('arrow', null)).toEqual({ kind: 'intrinsic' });
  });
});

describe('isResizable', () => {
  it('is true for a note and false for a Container', () => {
    const notes = board();
    addNote(notes, { x: 0, y: 0 });
    expect(isResizable(policyOf(only(notes)))).toBe(true);

    const containers = board();
    placeContainer(containers, childBoard(newBoardId()), { x: 0, y: 0 });
    expect(isResizable(policyOf(only(containers)))).toBe(false);
  });

  it('is false for a drawing, which is why no handle is drawn on one', () => {
    expect(isResizable({ kind: 'intrinsic' })).toBe(false);
  });
});

describe('clampSize', () => {
  it('ignores the request entirely for a fixed element', () => {
    const size = clampSize({ kind: 'fixed', size: CONTAINER_SIZE }, { width: 900, height: 40 });

    expect(size).toEqual(CONTAINER_SIZE);
  });

  it('never returns less than the measured content', () => {
    const size = clampSize(
      { kind: 'content' },
      { width: 100, height: 90 },
      { width: 220, height: 300 },
    );

    expect(size).toEqual({ width: 220, height: 300 });
  });

  it('holds the absolute floor when the content is smaller than it', () => {
    const size = clampSize(
      { kind: 'content' },
      { width: 10, height: 10 },
      { width: 20, height: 20 },
    );

    expect(size).toEqual({ width: MIN_ELEMENT_SIDE, height: MIN_ELEMENT_SIDE });
  });

  it('shrinks an element whose content asks for nothing', () => {
    const size = clampSize(
      { kind: 'content' },
      { width: 180, height: 120 },
      { width: 0, height: 0 },
    );

    expect(size).toEqual({ width: 180, height: 120 });
  });

  it('leaves a request already on the ratio untouched', () => {
    const size = clampSize({ kind: 'aspect', ratio: 2 }, { width: 400, height: 200 });

    expect(size).toEqual({ width: 400, height: 200 });
  });

  it('keeps the ratio when only the vertical axis is dragged', () => {
    const size = clampSize({ kind: 'aspect', ratio: 2 }, { width: 400, height: 400 });

    expect(size.width / size.height).toBeCloseTo(2, 5);
    expect(size.height).toBeGreaterThan(200);
  });

  it('keeps the ratio while lifting a tiny image off the floor', () => {
    const size = clampSize({ kind: 'aspect', ratio: 4 }, { width: 8, height: 2 });

    expect(size.height).toBeGreaterThanOrEqual(MIN_ELEMENT_SIDE);
    expect(size.width / size.height).toBeCloseTo(4, 5);
  });

  it('keeps the ratio when the request has gone negative', () => {
    const size = clampSize({ kind: 'aspect', ratio: 2 }, { width: -50, height: 30 });

    expect(size.width).toBeGreaterThanOrEqual(MIN_ELEMENT_SIDE);
    expect(size.height).toBeGreaterThanOrEqual(MIN_ELEMENT_SIDE);
    expect(size.width / size.height).toBeCloseTo(2, 5);
  });

  it('stops a link card at half the size it is laid out at', () => {
    const link = sizingPolicy('link', null);
    const size = clampSize(link, { width: 30, height: 20 });

    expect(size).toEqual({ width: LINK_SIZE.width / 2, height: LINK_SIZE.height / 2 });
  });

  it('grows a link card both ways when only its height is pulled', () => {
    const link = sizingPolicy('link', null);
    const size = clampSize(link, { width: LINK_SIZE.width, height: LINK_SIZE.height * 3 });

    expect(size.width).toBeGreaterThan(LINK_SIZE.width);
    expect(size.width / size.height).toBeCloseTo(LINK_SIZE.width / LINK_SIZE.height, 1);
  });

  it('ignores the content minimum for an image, which has none', () => {
    const size = clampSize(
      { kind: 'aspect', ratio: 1 },
      { width: 100, height: 100 },
      { width: 400, height: 400 },
    );

    expect(size).toEqual({ width: 100, height: 100 });
  });
});

describe('a resize walking into its own content', () => {
  const NOTE = { kind: 'content' } as const;
  const from = { width: 220, height: 160 };
  const fits = { overflowing: false };
  const hides = { overflowing: true };

  it('goes where the hand asks while the content still fits', () => {
    const walk = stepResize(NOTE, startResize(from), { width: 180, height: 140 }, fits);

    expect(walk.size).toEqual({ width: 180, height: 140 });
  });

  it('steps back to the last size that fitted, and stays there however far the hand goes', () => {
    let walk = stepResize(NOTE, startResize(from), { width: 180, height: 140 }, fits);
    walk = stepResize(NOTE, walk, { width: 140, height: 120 }, hides);

    expect(walk.size).toEqual(from);

    walk = stepResize(NOTE, walk, { width: 90, height: 90 }, fits);
    expect(walk.size).toEqual(from);
  });

  it('lets the same drag grow the element again afterwards', () => {
    let walk = stepResize(NOTE, startResize(from), { width: 180, height: 140 }, fits);
    walk = stepResize(NOTE, walk, { width: 140, height: 120 }, hides);
    walk = stepResize(NOTE, walk, { width: 400, height: 300 }, fits);

    expect(walk.size).toEqual({ width: 400, height: 300 });
  });

  it('takes no stale measurement as proof that a size holds its content', () => {
    let walk = stepResize(NOTE, startResize(from), { width: 180, height: 140 }, fits);
    walk = stepResize(
      NOTE,
      walk,
      { width: 120, height: 100 },
      { overflowing: false, isFresh: false },
    );
    walk = stepResize(NOTE, walk, { width: 90, height: 90 }, hides);

    expect(walk.size).toEqual(from);
  });

  it('lets a floor go when the hand pulls back out past it', () => {
    let walk = stepResize(NOTE, startResize(from), { width: 180, height: 140 }, fits);
    walk = stepResize(NOTE, walk, { width: 140, height: 120 }, hides);
    expect(walk.size).toEqual(from);

    walk = stepResize(NOTE, walk, { width: 400, height: 300 }, fits);
    expect(walk.size).toEqual({ width: 400, height: 300 });

    walk = stepResize(NOTE, walk, { width: 200, height: 150 }, fits);
    expect(walk.size).toEqual({ width: 200, height: 150 });
  });

  it('never holds an image back, whatever its body measured', () => {
    const image = { kind: 'aspect', ratio: 1 } as const;
    let walk = stepResize(image, startResize({ width: 400, height: 400 }), from, hides);
    walk = stepResize(image, walk, { width: 120, height: 120 }, hides);

    expect(walk.size).toEqual({ width: 120, height: 120 });
  });

  it('holds a frame at the corner of its cards, which was never measured', () => {
    const cards = { width: 300, height: 240 };
    const walk = stepResize(
      NOTE,
      startResize(from),
      { width: 100, height: 100 },
      {
        overflowing: false,
        hardMinimum: cards,
      },
    );

    expect(walk.size).toEqual(cards);
  });
});

describe('growthToFit', () => {
  it('grows the box when the content outgrew it', () => {
    const growth = growthToFit(
      { kind: 'content' },
      { width: 220, height: 160 },
      { width: 220, height: 260 },
    );

    expect(growth).toEqual({ width: 220, height: 260 });
  });

  it('returns nothing when the content already fits', () => {
    const growth = growthToFit(
      { kind: 'content' },
      { width: 220, height: 160 },
      { width: 200, height: 100 },
    );

    expect(growth).toBeNull();
  });

  it('stops instead of writing the size it already has', () => {
    const growth = growthToFit(
      { kind: 'content' },
      { width: 220, height: 160 },
      { width: 220, height: 160 },
    );

    expect(growth).toBeNull();
  });

  it('settles between two clients that measure the same note differently', () => {
    const wideFont = { width: 220, height: 240 };
    const narrowFont = { width: 220, height: 190 };

    const grown = growthToFit({ kind: 'content' }, { width: 220, height: 160 }, wideFont);
    expect(grown).toEqual({ width: 220, height: 240 });

    expect(
      growthToFit({ kind: 'content' }, grown ?? { width: 0, height: 0 }, narrowFont),
    ).toBeNull();
  });

  it('never grows an image or a Container', () => {
    const big = { width: 500, height: 500 };

    expect(growthToFit({ kind: 'aspect', ratio: 1 }, { width: 100, height: 100 }, big)).toBeNull();
    expect(growthToFit({ kind: 'fixed', size: CONTAINER_SIZE }, CONTAINER_SIZE, big)).toBeNull();
  });
});
