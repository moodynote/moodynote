import type { ElementId } from '@moodynote/shared-types';
import { describe, expect, it } from 'vitest';
import type * as Y from 'yjs';
import type { CanvasElement } from './elements';
import { renditionFor, sameView, type ElementViewProps } from './element-view';
import { touchedBy } from './use-element-revisions';

const node = {} as CanvasElement['node'];

const card = (overrides: Partial<CanvasElement> = {}): CanvasElement => ({
  id: 'a' as ElementId,
  type: 'note',
  x: 10,
  y: 20,
  width: 220,
  height: 160,
  rotation: 0,
  index: 'a0',
  locked: false,
  tags: [],
  parentId: null,
  node,
  ...overrides,
});

const noop = () => undefined;
const lifeSize = () => 1;
const doc = {} as Y.Doc;

const props = (overrides: Partial<ElementViewProps> = {}): ElementViewProps =>
  ({
    doc,
    element: card(),
    revision: 3,
    selected: false,
    grouped: false,
    editing: false,
    heldByOther: false,
    heldBy: null,
    chosenBy: null,
    readOnly: false,
    boardTakesPress: false,
    snapToGrid: false,
    scaleNow: lifeSize,
    rendition: 320,
    frameContentSize: null,
    boardTitles: null,
    boardFaces: null,
    converting: false,
    uploading: false,
    toBoardPoint: noop,
    onSelect: noop,
    onEdit: noop,
    onHold: noop,
    onRelease: noop,
    onConverted: noop,
    onMoveBy: noop,
    onAlign: noop,
    onDrop: noop,
    onResize: noop,
    onFit: noop,
    onRotate: noop,
    onOpenBoard: noop,
    onOpenLink: noop,
    ...overrides,
  }) as ElementViewProps;

describe('a card drawn again', () => {
  it('is not, when the board read it afresh and nothing about it changed', () => {
    expect(sameView(props(), props({ element: card() }))).toBe(true);
    expect(
      sameView(
        props({ frameContentSize: { width: 100, height: 80 } }),
        props({ frameContentSize: { width: 100, height: 80 } }),
      ),
    ).toBe(true);
  });

  it('is, when it moved, changed inside, or is shown differently', () => {
    expect(sameView(props(), props({ element: card({ x: 11 }) }))).toBe(false);
    expect(sameView(props(), props({ revision: 4 }))).toBe(false);
    expect(sameView(props(), props({ selected: true }))).toBe(false);
    expect(sameView(props(), props({ rendition: 1024 }))).toBe(false);
    expect(sameView(props(), props({ onSelect: () => undefined }))).toBe(false);
  });

  it('is not, for a step of the zoom that leaves its picture as it was', () => {
    const scaleNow = () => 1;
    expect(sameView(props({ scaleNow }), props({ scaleNow }))).toBe(true);
    const image = card({ type: 'image', width: 220 });
    expect(renditionFor(image, 1, 2)).toBe(renditionFor(image, 1.1, 2));
  });

  it('is not, for any step of the zoom, when it has no picture', () => {
    const note = card({ type: 'note', width: 220 });
    expect(renditionFor(note, 0.2, 1)).toBeNull();
    expect(renditionFor(note, 4, 2)).toBeNull();
    expect(renditionFor({ ...note, type: 'image' }, 0.2, 1)).toBe(320);
  });

  it('is, when a connector it is ends somewhere else', () => {
    const ends = (x: number) => ({ from: { x: 0, y: 0 }, to: { x, y: 0 } });
    expect(
      sameView(
        props({ element: card({ type: 'arrow', ends: ends(5) }) }),
        props({ element: card({ type: 'arrow', ends: ends(5) }) }),
      ),
    ).toBe(true);
    expect(
      sameView(
        props({ element: card({ type: 'arrow', ends: ends(5) }) }),
        props({ element: card({ type: 'arrow', ends: ends(6) }) }),
      ),
    ).toBe(false);
  });
});

describe('which elements a change touched', () => {
  it('names the ones added or removed, and the one a change inside belongs to', () => {
    const events = [
      { path: [], keysChanged: new Set(['a', 'b']) },
      { path: ['c', 'data'] },
      { path: ['d'] },
    ];
    expect(touchedBy(events, (event) => event.path.length === 0)).toEqual(
      new Set(['a', 'b', 'c', 'd']),
    );
  });
});
