import { SYSTEM_TEMPLATES, type BoardId, type ElementId } from '@moodynote/shared-types';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { createBoardDoc, getElements, getViewSettings, setViewSettings } from './document.js';
import { createElement, getElementNode, getNoteText, updateElement } from './element.js';
import { project } from './project.js';
import { ELEMENT_FIELD } from './schema.js';
import { assetIdsOf, fillFromTemplate, systemTemplate, templateOf } from './template.js';
import { extractPlainText } from './text.js';

const BOARD = '11111111-1111-4111-8111-111111111111' as BoardId;
const LINKED = '22222222-2222-4222-8222-222222222222';
const PICTURE = '33333333-3333-4333-8333-333333333333';
const FRAME_TITLE_HEIGHT = 32;

const note = (doc: Y.Doc, text: string, at = { x: 10, y: 20 }, parentId?: ElementId): ElementId =>
  createElement(doc, {
    type: 'note',
    ...at,
    width: 220,
    height: 160,
    parentId,
    data: { variant: 'sticky', color: '#ffffff' },
    text,
  });

const frame = (doc: Y.Doc, title: string, at = { x: 400, y: 300 }): ElementId =>
  createElement(doc, {
    type: 'frame',
    ...at,
    width: 560,
    height: 400,
    data: { title, color: '#e3e3e1' },
  });

const arrow = (
  doc: Y.Doc,
  source: ElementId | null,
  target: ElementId | null,
  targetPoint: { x: number; y: number } | null = null,
): ElementId =>
  createElement(doc, {
    type: 'arrow',
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    data: {
      sourceElementId: source,
      targetElementId: target,
      sourceAnchor: 'auto',
      targetAnchor: 'auto',
      sourcePoint: null,
      targetPoint,
      curvature: 'straight',
      lineStyle: 'solid',
      arrowheadStart: 'none',
      arrowheadEnd: 'arrow',
      color: '#1f2937',
      label: null,
    },
  });

const image = (doc: Y.Doc, assetId: string | null): ElementId =>
  createElement(doc, {
    type: 'image',
    x: 0,
    y: 600,
    width: 300,
    height: 200,
    data: { assetId: assetId as never, naturalWidth: 300, naturalHeight: 200, alt: null },
  });

const cards = (doc: Y.Doc) =>
  [...getElements(doc).values()].map((node) => ({
    type: node.get(ELEMENT_FIELD.type),
    x: node.get(ELEMENT_FIELD.x),
    y: node.get(ELEMENT_FIELD.y),
  }));

const field = (doc: Y.Doc, id: string, name: string): unknown =>
  getElementNode(doc, id as ElementId)?.get(name);

const dataField = (doc: Y.Doc, id: string, name: string): unknown => {
  const data = field(doc, id, ELEMENT_FIELD.data);
  return data instanceof Y.Map ? (data as Y.Map<unknown>).get(name) : undefined;
};

const idsOf = (doc: Y.Doc): string[] => [...getElements(doc).keys()];

describe('a board saved as a template', () => {
  it('keeps every card where it was, with its words, tags and grid', () => {
    const board = createBoardDoc(BOARD);
    const id = note(board, 'Palette first');
    updateElement(board, id, { tags: ['mood'], locked: true });
    setViewSettings(board, { snapToGrid: true });

    const template = templateOf(board);

    expect(cards(template)).toEqual([{ type: 'note', x: 10, y: 20 }]);
    expect(field(template, id, ELEMENT_FIELD.tags)).toEqual(['mood']);
    expect(field(template, id, ELEMENT_FIELD.locked)).toBe(true);
    expect(extractPlainText(getNoteText(template, id) ?? new Y.XmlFragment())).toBe(
      'Palette first',
    );
    expect(getViewSettings(template).snapToGrid).toBe(true);
  });

  it('leaves out a portal, a card the table would refuse and a picture still on its way', () => {
    const board = createBoardDoc(BOARD);
    note(board, 'Stays');
    createElement(board, {
      type: 'container',
      x: 0,
      y: 0,
      width: 200,
      height: 150,
      data: { linkedBoardId: LINKED as BoardId, title: 'Sub', color: '#ffffff', icon: null },
    });
    image(board, null);
    const broken = note(board, 'Broken');
    updateElement(board, broken, { width: -5 });

    expect(cards(templateOf(board)).map((card) => card.type)).toEqual(['note']);
  });

  it('puts a card whose frame cannot come where it was on the board', () => {
    const board = createBoardDoc(BOARD);
    const id = frame(board, 'Broken', { x: 400, y: 300 });
    const inside = note(board, 'Inside', { x: 16, y: 48 }, id);
    updateElement(board, id, { height: -1 });

    const template = templateOf(board);

    expect(cards(template)).toEqual([{ type: 'note', x: 416, y: 348 }]);
    expect(field(template, inside, ELEMENT_FIELD.parentId)).toBeNull();
  });

  it('takes a connector only with both the cards it joins', () => {
    const board = createBoardDoc(BOARD);
    const noteA = note(board, 'A');
    const noteB = note(board, 'B', { x: 400, y: 20 });
    const joined = arrow(board, noteA, noteB);
    const loose = arrow(board, noteA, null, { x: 900, y: 900 });
    const outside = '44444444-4444-4444-8444-444444444444' as ElementId;
    arrow(board, noteA, outside);

    expect(idsOf(templateOf(board)).sort()).toEqual([noteA, noteB, joined, loose].sort());
  });

  it('keeps the stored files its cards name, each once', () => {
    const board = createBoardDoc(BOARD);
    image(board, PICTURE);
    image(board, PICTURE);
    expect(assetIdsOf(templateOf(board))).toEqual([PICTURE]);
  });
});

describe('a frame saved as a template', () => {
  it('has the frame at the origin, what it holds inside it, and nothing else', () => {
    const board = createBoardDoc(BOARD);
    const id = frame(board, 'Faces');
    const inside = note(board, 'Inside', { x: 16, y: 48 }, id);
    note(board, 'Elsewhere', { x: 2000, y: 2000 });

    const template = templateOf(board, id);

    expect(idsOf(template).sort()).toEqual([id, inside].sort());
    expect(cards(template)).toContainEqual({ type: 'frame', x: 0, y: 0 });
    expect(field(template, inside, ELEMENT_FIELD.x)).toBe(16);
    expect(field(template, inside, ELEMENT_FIELD.parentId)).toBe(id);
  });

  it('takes the connectors between what it holds, their free ends moved with it', () => {
    const board = createBoardDoc(BOARD);
    const id = frame(board, 'Flow', { x: 400, y: 300 });
    const noteA = note(board, 'A', { x: 16, y: 48 }, id);
    const noteB = note(board, 'B', { x: 300, y: 48 }, id);
    const outside = note(board, 'Out', { x: 2000, y: 0 });
    const joined = arrow(board, noteA, noteB);
    const pointing = arrow(board, noteA, null, { x: 500, y: 600 });
    arrow(board, noteA, outside);
    arrow(board, null, null, { x: 0, y: 0 });

    const template = templateOf(board, id);

    expect(idsOf(template).sort()).toEqual([id, noteA, noteB, joined, pointing].sort());
    expect(dataField(template, pointing, 'targetPoint')).toEqual({ x: 100, y: 300 });
  });

  it('is empty for anything but a frame', () => {
    const board = createBoardDoc(BOARD);
    expect(getElements(templateOf(board, note(board, 'Not a frame'))).size).toBe(0);
  });
});

describe('a board made from a template', () => {
  it('gets copies under new ids, framed and joined as they were', () => {
    const board = createBoardDoc(BOARD);
    const id = frame(board, 'Pair');
    const noteA = note(board, 'A', { x: 16, y: 48 }, id);
    const noteB = note(board, 'B', { x: 300, y: 48 }, id);
    arrow(board, noteA, noteB);
    setViewSettings(board, { showDotGrid: false });
    const template = templateOf(board);

    const made = createBoardDoc('55555555-5555-4555-8555-555555555555' as BoardId);
    fillFromTemplate(made, template);

    const ids = idsOf(made);
    expect(ids).toHaveLength(4);
    expect(ids.filter((each) => idsOf(board).includes(each))).toEqual([]);
    const madeFrame = ids.find((each) => field(made, each, ELEMENT_FIELD.type) === 'frame');
    const madeNotes = ids.filter((each) => field(made, each, ELEMENT_FIELD.type) === 'note');
    for (const each of madeNotes) expect(field(made, each, ELEMENT_FIELD.parentId)).toBe(madeFrame);
    const madeArrow = ids.find((each) => field(made, each, ELEMENT_FIELD.type) === 'arrow') ?? '';
    expect([
      dataField(made, madeArrow, 'sourceElementId'),
      dataField(made, madeArrow, 'targetElementId'),
    ]).toEqual(expect.arrayContaining(madeNotes));
    expect(getViewSettings(made).showDotGrid).toBe(false);
    expect(project(made).rejected).toEqual([]);
  });

  it('shares no card with another board made from the same template', () => {
    const board = createBoardDoc(BOARD);
    note(board, 'Once');
    const template = templateOf(board);
    const first = createBoardDoc(BOARD);
    const second = createBoardDoc(BOARD);
    fillFromTemplate(first, template);
    fillFromTemplate(second, template);
    expect(idsOf(first)[0]).not.toBe(idsOf(second)[0]);
  });

  it('comes through a template sent as bytes and taken again', () => {
    const board = createBoardDoc(BOARD);
    note(board, 'Sent');
    const sent = new Y.Doc();
    Y.applyUpdate(sent, Y.encodeStateAsUpdate(templateOf(board)));

    const made = createBoardDoc(BOARD);
    fillFromTemplate(made, templateOf(sent));
    const [id] = idsOf(made);
    expect(extractPlainText(getNoteText(made, id as ElementId) ?? new Y.XmlFragment())).toBe(
      'Sent',
    );
  });
});

describe("the instance's templates", () => {
  it.each(SYSTEM_TEMPLATES)('%s fills a board the table takes whole', (key) => {
    const made = createBoardDoc(BOARD);
    fillFromTemplate(made, systemTemplate(key));
    const projected = project(made);

    expect(projected.rejected).toEqual([]);
    const frames = projected.elements.filter((element) => element.type === 'frame');
    expect(frames.length).toBeGreaterThan(0);
    for (const each of frames) expect(each.data).toMatchObject({ title: expect.any(String) });
    for (const each of projected.elements.filter((element) => element.type === 'note')) {
      const holder = frames.find((candidate) => candidate.id === each.parentElementId);
      expect(holder).toBeDefined();
      if (holder === undefined) continue;
      expect(each.y).toBeGreaterThanOrEqual(FRAME_TITLE_HEIGHT);
      expect(each.x + each.width).toBeLessThanOrEqual(holder.width);
      expect(each.y + each.height).toBeLessThanOrEqual(holder.height);
    }
  });
});
