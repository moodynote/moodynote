import { describe, expect, it } from 'vitest';
import type { ElementId, TrashedCard } from '@moodynote/shared-types';
import * as Y from 'yjs';
import { createElement, deleteElement, getElementNode, getNoteText } from './element.js';
import { project } from './project.js';
import { richTextOf } from './rich-text.js';
import { extractPlainText } from './text.js';
import { addFrame, addNote, makeBoardDoc } from './test-support.js';
import { restoreCards } from './trash.js';

const TIMESTAMP = '2026-11-30T12:00:00.000Z';

const toTrashedCard = (doc: Y.Doc, id: ElementId): TrashedCard => {
  const row = project(doc).elements.find((element) => element.id === id);
  if (row === undefined) throw new Error(`no card ${id}`);
  return {
    id: row.id,
    type: row.type,
    parentElementId: row.parentElementId,
    x: row.x,
    y: row.y,
    width: row.width,
    height: row.height,
    rotation: row.rotation,
    locked: row.locked,
    tags: row.tags,
    data: row.data,
    content: row.content,
    label: row.searchText,
    linkedBoardId: null,
    deletedAt: TIMESTAMP,
    goesAt: TIMESTAMP,
  };
};

describe('a card from the trash', () => {
  it('is a note as it was: its words, their marks and its mentions, under its own id', () => {
    const doc = makeBoardDoc();
    const id = addNote(doc, { text: '' });
    doc.transact(() => {
      const paragraph = getNoteText(doc, id)?.get(0) as Y.XmlElement;
      const plain = new Y.XmlText();
      paragraph.insert(0, [plain]);
      plain.insert(0, 'Warmer ');
      plain.insert(7, 'please', { bold: true });
      const mention = new Y.XmlElement('mention');
      paragraph.insert(1, [mention]);
      mention.setAttribute('id', '01a03f32-0000-7000-8000-0000000000a1');
      mention.setAttribute('label', 'Ada');
      mention.setAttribute('mentionSuggestionChar', '@');
    });
    const before = richTextOf(getNoteText(doc, id)!);
    const card = toTrashedCard(doc, id);
    deleteElement(doc, id);

    expect(restoreCards(doc, [card])).toEqual([id]);

    const fragment = getNoteText(doc, id)!;
    expect(richTextOf(fragment)).toEqual(before);
    expect(extractPlainText(fragment)).toBe('Warmer please@Ada');
  });

  it('stays where it was on the board when its Frame did not come back', () => {
    const doc = makeBoardDoc();
    const frame = addFrame(doc);
    getElementNode(doc, frame)?.set('x', 100);
    getElementNode(doc, frame)?.set('y', 50);
    const inside = createElement(doc, {
      type: 'sticker',
      x: 20,
      y: 30,
      width: 40,
      height: 40,
      parentId: frame,
      data: { emoji: '🎨' },
    });
    const frameCard = toTrashedCard(doc, frame);
    const insideCard = toTrashedCard(doc, inside);
    deleteElement(doc, frame);
    deleteElement(doc, inside);

    restoreCards(doc, [insideCard], [frameCard, insideCard]);
    const node = getElementNode(doc, inside);
    expect([node?.get('x'), node?.get('y'), node?.get('parentId')]).toEqual([120, 80, null]);
  });

  it('goes back inside its Frame when they come back together, Frame first', () => {
    const doc = makeBoardDoc();
    const frame = addFrame(doc);
    const inside = createElement(doc, {
      type: 'sticker',
      x: 20,
      y: 30,
      width: 40,
      height: 40,
      parentId: frame,
      data: { emoji: '🎨' },
    });
    const cards = [toTrashedCard(doc, inside), toTrashedCard(doc, frame)];
    deleteElement(doc, inside);
    deleteElement(doc, frame);

    expect(restoreCards(doc, cards)).toEqual([frame, inside]);
    expect(getElementNode(doc, inside)?.get('parentId')).toBe(frame);
  });

  it('is left alone when it is already on the board', () => {
    const doc = makeBoardDoc();
    const id = addNote(doc, { text: 'Here' });
    expect(restoreCards(doc, [toTrashedCard(doc, id)])).toEqual([]);
  });
});
