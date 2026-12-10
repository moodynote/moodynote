import type { BoardId, ElementId } from '@moodynote/shared-types';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { clippingText, restoreElements, snapshotElements, type Clipping } from './copy.js';
import { createBoardDoc, getElements } from './document.js';
import { createElement, getElementNode, updateElement } from './element.js';
import { ELEMENT_FIELD, NOTE_TEXT_FIELD } from './schema.js';
import { extractPlainText } from './text.js';

const BOARD = '11111111-1111-4111-8111-111111111111' as BoardId;
const TARGET = '22222222-2222-4222-8222-222222222222';

const note = (doc: Y.Doc, text: string, at = { x: 10, y: 20 }): ElementId =>
  createElement(doc, {
    type: 'note',
    x: at.x,
    y: at.y,
    width: 240,
    height: 120,
    data: { color: '#ffffff', variant: 'flat' } as never,
    text,
  });

const copied = (doc: Y.Doc, ids: ElementId[]): Clipping => {
  const clipping = snapshotElements(doc, ids);
  if (clipping === null) throw new Error('nothing in the selection could be copied');
  return clipping;
};

const pasted = (doc: Y.Doc, clipping: Clipping, at = { x: 0, y: 0 }): ElementId => {
  const [first] = restoreElements(doc, clipping, at);
  if (first === undefined) throw new Error('the clipping placed nothing');
  return first;
};

const noteText = (doc: Y.Doc, id: ElementId): string => {
  const data = getElementNode(doc, id)?.get(ELEMENT_FIELD.data);
  const fragment = data instanceof Y.Map ? data.get(NOTE_TEXT_FIELD) : null;
  return fragment instanceof Y.XmlFragment ? extractPlainText(fragment) : '';
};

const indexOf = (doc: Y.Doc, id: ElementId): string => {
  const value = getElementNode(doc, id)?.get(ELEMENT_FIELD.index);
  return typeof value === 'string' ? value : '';
};

describe('copying elements', () => {
  it('carries the tags of a card with it', () => {
    const source = createBoardDoc(BOARD);
    const id = note(source, 'Tagged');
    updateElement(source, id, { tags: ['moodboard', 'ui'] });

    const destination = createBoardDoc(BOARD);
    const copy = pasted(destination, copied(source, [id]));
    expect(getElementNode(destination, copy)?.get(ELEMENT_FIELD.tags)).toEqual(['moodboard', 'ui']);
  });

  it('carries a note to another board with its text', () => {
    const source = createBoardDoc(BOARD);
    const clipping = copied(source, [note(source, 'Palette reference')]);

    const destination = createBoardDoc(BOARD);
    expect(noteText(destination, pasted(destination, clipping))).toBe('Palette reference');
  });

  it('survives the board it was taken from being destroyed', () => {
    const source = createBoardDoc(BOARD);
    const clipping = copied(source, [note(source, 'Still here')]);
    source.destroy();

    const destination = createBoardDoc(BOARD);
    expect(noteText(destination, pasted(destination, clipping))).toBe('Still here');
  });

  it('can be pasted more than once', () => {
    const doc = createBoardDoc(BOARD);
    const clipping = copied(doc, [note(doc, 'Twice')]);

    const first = pasted(doc, clipping);
    const second = pasted(doc, clipping, { x: 400, y: 0 });

    expect(first).not.toBe(second);
    expect([noteText(doc, first), noteText(doc, second)]).toEqual(['Twice', 'Twice']);
  });

  it('keeps an image pointing at the asset already stored', () => {
    const doc = createBoardDoc(BOARD);
    const image = createElement(doc, {
      type: 'image',
      x: 0,
      y: 0,
      width: 300,
      height: 200,
      data: { assetId: TARGET, naturalWidth: 600, naturalHeight: 400 } as never,
    });

    const copy = getElementNode(doc, pasted(doc, copied(doc, [image])))?.get(ELEMENT_FIELD.data);

    expect(copy instanceof Y.Map ? copy.get('assetId') : null).toBe(TARGET);
  });

  it('keeps the arrangement of a group and reports the box it fills', () => {
    const doc = createBoardDoc(BOARD);
    const clipping = copied(doc, [
      note(doc, 'left', { x: 100, y: 100 }),
      note(doc, 'right', { x: 400, y: 160 }),
    ]);

    expect(clipping.elements.map((entry) => [entry.dx, entry.dy])).toEqual([
      [0, 0],
      [300, 60],
    ]);
    expect([clipping.width, clipping.height]).toEqual([540, 180]);
  });

  it('measures a framed card from the board, not from its frame', () => {
    const doc = createBoardDoc(BOARD);
    const frame = createElement(doc, {
      type: 'frame',
      x: 500,
      y: 300,
      width: 400,
      height: 300,
      data: { title: null, color: '#e5e3dd' },
    });
    const child = note(doc, 'inside', { x: 40, y: 60 });
    updateElement(doc, child, { parentId: frame });

    const clipping = copied(doc, [frame, child]);

    expect(clipping.elements.map((entry) => [entry.dx, entry.dy])).toEqual([
      [0, 0],
      [40, 60],
    ]);
  });

  it('refuses a portal, and copies the rest of the selection anyway', () => {
    const doc = createBoardDoc(BOARD);
    const portal = createElement(doc, {
      type: 'container',
      x: 0,
      y: 0,
      width: 160,
      height: 120,
      data: { linkedBoardId: TARGET, title: 'Characters', color: '#1c5f59', icon: null } as never,
    });
    const alongside = note(doc, 'Alongside');

    expect(snapshotElements(doc, [portal])).toBeNull();
    expect(copied(doc, [portal, alongside]).elements.map((entry) => entry.type)).toEqual(['note']);
  });

  it('reports nothing for a selection that is gone', () => {
    const doc = createBoardDoc(BOARD);
    expect(snapshotElements(doc, ['33333333-3333-4333-8333-333333333333' as ElementId])).toBeNull();
  });

  it('puts what it pastes on top of what was already there', () => {
    const doc = createBoardDoc(BOARD);
    const under = note(doc, 'under');
    const over = pasted(doc, copied(doc, [under]));

    expect(indexOf(doc, over) > indexOf(doc, under)).toBe(true);
    expect(getElements(doc).size).toBe(2);
  });
});

describe('the text of a clipping', () => {
  it("is a note's words", () => {
    const doc = createBoardDoc(BOARD);
    expect(clippingText(copied(doc, [note(doc, 'Palette reference')]))).toBe('Palette reference');
  });

  it("is a link's address", () => {
    const doc = createBoardDoc(BOARD);
    const link = createElement(doc, {
      type: 'link',
      x: 0,
      y: 0,
      width: 280,
      height: 96,
      data: { url: 'https://example.com/art', title: null } as never,
    });

    expect(clippingText(copied(doc, [link]))).toBe('https://example.com/art');
  });

  it('separates what was copied together, and leaves out what has nothing to say', () => {
    const doc = createBoardDoc(BOARD);
    const image = createElement(doc, {
      type: 'image',
      x: 0,
      y: 300,
      width: 300,
      height: 200,
      data: { assetId: TARGET, naturalWidth: 600, naturalHeight: 400 } as never,
    });
    const clipping = copied(doc, [note(doc, 'first'), image, note(doc, 'second')]);

    expect(clippingText(clipping)).toBe('first\n\nsecond');
  });

  it('is empty for a picture, which says nothing in words', () => {
    const doc = createBoardDoc(BOARD);
    const image = createElement(doc, {
      type: 'image',
      x: 0,
      y: 0,
      width: 300,
      height: 200,
      data: { assetId: TARGET, naturalWidth: 600, naturalHeight: 400 } as never,
    });

    expect(clippingText(copied(doc, [image]))).toBe('');
  });
});

describe('copying a drawing', () => {
  const stroke = (doc: Y.Doc): ElementId =>
    createElement(doc, {
      type: 'drawing',
      x: 40,
      y: 60,
      width: 100,
      height: 50,
      data: {
        tool: 'pen',
        color: '#33312c',
        size: 4,
        pressureFrom: 'velocity',
        points: [0, 0, 0.5, 50, 25, 0.7, 100, 50, 0.4],
      } as never,
    });

  it('carries the samples across, and the copy is not the original', () => {
    const doc = createBoardDoc(BOARD);
    const source = stroke(doc);
    const copy = pasted(doc, copied(doc, [source]), { x: 200, y: 300 });

    const data = getElementNode(doc, copy)?.get(ELEMENT_FIELD.data);
    const points = data instanceof Y.Map ? data.get('points') : null;

    expect(points).toEqual([0, 0, 0.5, 50, 25, 0.7, 100, 50, 0.4]);
    expect(getElementNode(doc, copy)?.get(ELEMENT_FIELD.x)).toBe(200);
    expect(getElementNode(doc, source)?.get(ELEMENT_FIELD.data)).not.toBe(data);
  });

  it('says nothing in words either', () => {
    const doc = createBoardDoc(BOARD);

    expect(clippingText(copied(doc, [stroke(doc)]))).toBe('');
  });
});

describe('copying a connector', () => {
  const between = (
    doc: Y.Doc,
    source: ElementId | null,
    target: ElementId | null,
    points: { source?: { x: number; y: number }; target?: { x: number; y: number } } = {},
    box = { x: 0, y: 0, width: 100, height: 100 },
  ): ElementId =>
    createElement(doc, {
      type: 'arrow',
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
      data: {
        sourceElementId: source,
        targetElementId: target,
        sourceAnchor: 'auto',
        targetAnchor: 'auto',
        sourcePoint: points.source ?? null,
        targetPoint: points.target ?? null,
        curvature: 'straight',
        lineStyle: 'solid',
        arrowheadStart: 'none',
        arrowheadEnd: 'arrow',
        color: '#33312c',
        label: null,
      } as never,
    });

  const dataOf = (doc: Y.Doc, id: ElementId): Y.Map<unknown> => {
    const data = getElementNode(doc, id)?.get(ELEMENT_FIELD.data);
    if (!(data instanceof Y.Map)) throw new Error('that element has no data');
    return data;
  };

  it('holds the copies rather than what was copied', () => {
    const doc = createBoardDoc(BOARD);
    const first = note(doc, 'from', { x: 0, y: 0 });
    const second = note(doc, 'to', { x: 400, y: 0 });
    const arrow = between(doc, first, second);

    const created = restoreElements(doc, copied(doc, [first, second, arrow]), { x: 0, y: 800 });
    const copiedArrow = created.find(
      (id) => getElementNode(doc, id)?.get(ELEMENT_FIELD.type) === 'arrow',
    );
    if (copiedArrow === undefined) throw new Error('the arrow did not travel');

    const ends = dataOf(doc, copiedArrow);
    expect(created).toContain(ends.get('sourceElementId'));
    expect(created).toContain(ends.get('targetElementId'));
    expect(ends.get('sourceElementId')).not.toBe(first);
    expect(ends.get('targetElementId')).not.toBe(second);
  });

  it('stays behind when only one of the cards it holds is copied', () => {
    const doc = createBoardDoc(BOARD);
    const first = note(doc, 'from', { x: 0, y: 0 });
    const second = note(doc, 'to', { x: 400, y: 0 });
    const arrow = between(doc, first, second);

    const created = restoreElements(doc, copied(doc, [first, arrow]), { x: 0, y: 800 });

    expect(created).toHaveLength(1);
    expect(getElementNode(doc, created[0]!)?.get(ELEMENT_FIELD.type)).toBe('note');
  });

  it('carries a free end along with the group', () => {
    const doc = createBoardDoc(BOARD);
    const first = note(doc, 'from', { x: 100, y: 100 });
    const arrow = between(
      doc,
      first,
      null,
      { target: { x: 500, y: 300 } },
      { x: 100, y: 100, width: 400, height: 200 },
    );

    const created = restoreElements(doc, copied(doc, [first, arrow]), { x: 0, y: 0 });
    const copiedArrow = created.find(
      (id) => getElementNode(doc, id)?.get(ELEMENT_FIELD.type) === 'arrow',
    );
    if (copiedArrow === undefined) throw new Error('the arrow did not travel');

    expect(dataOf(doc, copiedArrow).get('targetPoint')).toEqual({ x: 400, y: 200 });
  });
});
