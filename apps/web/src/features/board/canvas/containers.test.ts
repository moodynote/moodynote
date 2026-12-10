import { createBoardDoc, updateElement } from '@moodynote/board-doc';
import type { Board, BoardId } from '@moodynote/shared-types';
import { describe, expect, it } from 'vitest';
import {
  containerTitle,
  findUnplacedChildren,
  linkedBoardId,
  outgrownPortals,
  placeContainer,
  pointsNowhere,
} from './containers';
import { addNote, readElements } from './elements';

const PARENT = '11111111-1111-4111-8111-111111111111' as BoardId;
const CHILD = '22222222-2222-4222-8222-222222222222' as BoardId;
const OTHER = '33333333-3333-4333-8333-333333333333' as BoardId;

const board = (id: BoardId, title: string, parentBoardId: BoardId | null): Board => ({
  id,
  workspaceId: '44444444-4444-4444-8444-444444444444' as Board['workspaceId'],
  parentBoardId,
  title,
  icon: null,
  iconColor: null,
  thumbnailVersion: null,
  createdAt: '2026-07-29T00:00:00.000Z',
  updatedAt: '2026-07-29T00:00:00.000Z',
  tags: [],
});

describe('reading a canvas', () => {
  it('places a container at the position given, rounded to whole units', () => {
    const doc = createBoardDoc(PARENT);
    placeContainer(doc, board(CHILD, 'Characters', PARENT), { x: 40.4, y: 90.6 });

    const [element] = readElements(doc);
    expect(element).toMatchObject({ type: 'container', x: 40, y: 91 });
    expect(element === undefined ? null : linkedBoardId(element)).toBe(CHILD);
  });

  it('reports no linked board for an element that is not a portal', () => {
    const doc = createBoardDoc(PARENT);
    addNote(doc, { x: 0, y: 0 });

    const [element] = readElements(doc);
    expect(element === undefined ? 'missing' : linkedBoardId(element)).toBeNull();
  });

  it('orders elements by their fractional index, not by insertion into the map', () => {
    const doc = createBoardDoc(PARENT);
    const first = addNote(doc, { x: 0, y: 0 });
    const second = addNote(doc, { x: 0, y: 0 });

    expect(readElements(doc).map((element) => element.id)).toEqual([first, second]);
    expect(readElements(doc)[0]?.index).not.toBe(readElements(doc)[1]?.index);
  });
});

describe('a portal whose board is gone', () => {
  const titles = (...ids: BoardId[]) => new Map(ids.map((id) => [id as string, 'A board']));

  it('says nothing while the board list is still in flight', () => {
    expect(pointsNowhere(CHILD, null)).toBe(false);
  });

  it('finds a portal missing from the list that did arrive', () => {
    expect(pointsNowhere(CHILD, titles(OTHER))).toBe(true);
  });

  it('leaves a portal whose board is there', () => {
    expect(pointsNowhere(CHILD, titles(CHILD, OTHER))).toBe(false);
  });

  it('treats an empty list as an answer', () => {
    expect(pointsNowhere(CHILD, new Map())).toBe(true);
  });

  it('says nothing about an element that is not a portal', () => {
    expect(pointsNowhere(null, titles(CHILD))).toBe(false);
  });

  it('keeps the name the card was placed with', () => {
    const doc = createBoardDoc(PARENT);
    placeContainer(doc, board(CHILD, 'Characters', PARENT), { x: 0, y: 0 });

    const [element] = readElements(doc);
    expect(element === undefined ? null : containerTitle(element)).toBe('Characters');
  });
});

describe('unplaced children', () => {
  it('reports a child board that no container points at', () => {
    const doc = createBoardDoc(PARENT);
    const children = [board(CHILD, 'Orphan', PARENT)];

    expect(findUnplacedChildren(doc, children, PARENT).map((entry) => entry.id)).toEqual([CHILD]);
  });

  it('stops reporting it once it is placed', () => {
    const doc = createBoardDoc(PARENT);
    const child = board(CHILD, 'Orphan', PARENT);
    placeContainer(doc, child, { x: 0, y: 0 });

    expect(findUnplacedChildren(doc, [child], PARENT)).toEqual([]);
  });

  it('leaves boards belonging to another parent alone', () => {
    const doc = createBoardDoc(PARENT);
    const elsewhere = board(OTHER, 'Elsewhere', CHILD);

    expect(findUnplacedChildren(doc, [elsewhere], PARENT)).toEqual([]);
  });
});

describe('a portal of the old size', () => {
  it('grows to the new one about its middle, and a portal already that size is left alone', () => {
    const doc = createBoardDoc(PARENT);
    const old = placeContainer(doc, board(CHILD, 'Forest', PARENT), { x: 100, y: 100 });
    updateElement(doc, old, { width: 120, height: 120 });
    placeContainer(doc, board(OTHER, 'Sea', PARENT), { x: 600, y: 100 });
    addNote(doc, { x: 0, y: 0 });

    expect(outgrownPortals(readElements(doc))).toEqual([
      { id: old, x: 60, y: 85, width: 200, height: 150 },
    ]);
  });
});
