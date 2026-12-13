import { newBoardId } from '@moodynote/shared-types';
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { createElement, getElementNode, getNoteText, updateElement } from './element.js';
import { project } from './project.js';
import { ELEMENT_FIELD } from './schema.js';
import { addFrame, addNote, makeBoardDoc, TEST_BOARD_ID } from './test-support.js';

describe('project', () => {
  it('refuses a document that was not created through createBoardDoc', () => {
    expect(() => project(new Y.Doc())).toThrow(/boardId/);
  });

  it('reports the board id from the document itself', () => {
    expect(project(makeBoardDoc()).boardId).toBe(TEST_BOARD_ID);
  });

  it('projects the tags of a card as they are kept, and none for a field it cannot read', () => {
    const doc = makeBoardDoc();
    const tagged = addNote(doc);
    const malformed = addNote(doc);
    updateElement(doc, tagged, { tags: [' UI ', 'ui', 'Level  Art'] });
    getElementNode(doc, malformed)?.set(ELEMENT_FIELD.tags, 'not a list');

    const { elements, rejected } = project(doc);
    expect(rejected).toEqual([]);
    expect(elements.find((element) => element.id === tagged)?.tags).toEqual(['ui', 'level art']);
    expect(elements.find((element) => element.id === malformed)?.tags).toEqual([]);
  });

  it('projects an empty board to an empty element list', () => {
    expect(project(makeBoardDoc()).elements).toEqual([]);
  });

  it('assigns contiguous zIndex values in render order', () => {
    const doc = makeBoardDoc();
    addNote(doc);
    addNote(doc);
    addNote(doc);

    expect(project(doc).elements.map((e) => e.zIndex)).toEqual([0, 1, 2]);
  });

  it('derives zIndex from the fractional index, not from insertion order', () => {
    const doc = makeBoardDoc();
    const first = addNote(doc);
    const second = addNote(doc);

    updateElement(doc, first, { index: 'z0' });

    expect(project(doc).elements.map((e) => e.id)).toEqual([second, first]);
  });

  it('extracts note text into searchText and keeps it out of the projected data', () => {
    const doc = makeBoardDoc();
    addNote(doc, { text: 'Brutalist architecture reference' });

    const [element] = project(doc).elements;
    expect(element?.searchText).toBe('Brutalist architecture reference');
    expect(element?.data).toEqual({ variant: 'flat', color: '#ffffff' });
  });

  it('reads a mention in a note as its character and its name', () => {
    const doc = makeBoardDoc();
    const id = addNote(doc, { text: 'Ask ' });
    const paragraph = getNoteText(doc, id)?.get(0);
    if (!(paragraph instanceof Y.XmlElement)) throw new Error('no paragraph');
    doc.transact(() => {
      const mention = new Y.XmlElement('mention');
      paragraph.insert(paragraph.length, [mention, new Y.XmlText(' about it')]);
      mention.setAttribute('id', '01a03f32-0000-7000-8000-0000000000a1');
      mention.setAttribute('label', 'Ada');
      mention.setAttribute('mentionSuggestionChar', '@');
    });

    expect(project(doc).elements[0]?.searchText).toBe('Ask @Ada about it');
  });

  it('collects searchable text from a link card', () => {
    const doc = makeBoardDoc();
    createElement(doc, {
      type: 'link',
      x: 0,
      y: 0,
      width: 320,
      height: 200,
      data: {
        url: 'https://example.com/art',
        title: 'Art direction',
        description: 'Colour studies',
        imageAssetId: null,
        iconAssetId: null,
        siteName: 'Example',
        fetchedAt: null,
      },
    });

    expect(project(doc).elements[0]?.searchText).toBe('Art direction Colour studies Example');
  });

  it.each([
    ['a word', { word: 'Final', color: '#c8452f' }, 'Final'],
    ['a date', { date: '2026-03-09', color: '#33332f' }, '2026-03-09'],
    ['a mark', { mark: 'love' as const, color: '#c8452f' }, ''],
    ['an emoji', { emoji: '👍' }, '👍'],
  ])('projects a sticker of %s, and finds it by what it says', (_, data, searchText) => {
    const doc = makeBoardDoc();
    createElement(doc, { type: 'sticker', x: 0, y: 0, width: 72, height: 72, data });

    const { elements, rejected } = project(doc);
    expect(rejected).toEqual([]);
    expect(elements[0]).toMatchObject({ data, searchText });
  });

  it('leaves searchText empty for elements that carry no text', () => {
    const doc = makeBoardDoc();
    createElement(doc, {
      type: 'drawing',
      x: 0,
      y: 0,
      width: 100,
      height: 100,
      data: {
        tool: 'pen',
        color: '#000000',
        size: 4,
        pressureFrom: 'velocity',
        points: [0, 0, 0.5, 10, 10, 0.5],
      },
    });

    expect(project(doc).elements[0]?.searchText).toBe('');
  });

  it('preserves frame membership', () => {
    const doc = makeBoardDoc();
    const frame = addFrame(doc);
    const child = addNote(doc);
    updateElement(doc, child, { parentId: frame });

    const projected = project(doc).elements.find((e) => e.id === child);
    expect(projected?.parentElementId).toBe(frame);
  });

  it('rejects a malformed element without discarding the rest of the board', () => {
    const doc = makeBoardDoc();
    const good = addNote(doc);
    const bad = addNote(doc);

    const node = doc.getMap('elements').get(bad) as Y.Map<unknown>;
    (node.get('data') as Y.Map<unknown>).set('color', 'not-a-colour');

    const result = project(doc);
    expect(result.elements.map((e) => e.id)).toEqual([good]);
    expect(result.rejected).toHaveLength(1);
    expect(result.rejected[0]?.id).toBe(bad);
  });

  it('accepts a connector, ends and all', () => {
    const doc = makeBoardDoc();
    const from = addNote(doc);
    const arrow = createElement(doc, {
      type: 'arrow',
      x: 0,
      y: 0,
      width: 400,
      height: 200,
      data: {
        sourceElementId: from,
        targetElementId: null,
        sourceAnchor: 'auto',
        targetAnchor: 'auto',
        sourcePoint: null,
        targetPoint: { x: 400, y: 200 },
        curvature: 'curved',
        lineStyle: 'dashed',
        arrowheadStart: 'none',
        arrowheadEnd: 'arrow',
        color: '#33312c',
        label: null,
      } as never,
    });

    const result = project(doc);
    expect(result.rejected).toEqual([]);
    expect(result.elements.find((element) => element.id === arrow)?.type).toBe('arrow');
  });

  it('is deterministic: the same document always projects identically', () => {
    const doc = makeBoardDoc(newBoardId());
    addNote(doc, { text: 'one' });
    addNote(doc, { text: 'two' });
    addFrame(doc);

    expect(project(doc)).toEqual(project(doc));
  });
});
