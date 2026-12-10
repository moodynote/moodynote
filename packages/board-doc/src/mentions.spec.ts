import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { createElement, getNoteText } from './element.js';
import { noteMentions } from './mentions.js';
import { addNote, makeBoardDoc } from './test-support.js';

const ADA = '01a03f32-0000-7000-8000-0000000000a1';
const MOODS = '01a03f32-0000-7000-8000-0000000000b1';
const BO = '01a03f32-0000-7000-8000-0000000000a2';

const appendMention = (doc: Y.Doc, id: string, attributes: Record<string, string>) => {
  const paragraph = getNoteText(doc, id as never)?.get(0);
  if (!(paragraph instanceof Y.XmlElement)) throw new Error('no paragraph');
  doc.transact(() => {
    const node = new Y.XmlElement('mention');
    paragraph.insert(paragraph.length, [node, new Y.XmlText(' ')]);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  });
};

describe('the mentions in the notes of a board', () => {
  it('finds each one with its note, what it points at, who wrote it and the text to quote', () => {
    const doc = makeBoardDoc();
    const note = addNote(doc, { text: 'Ask ' });
    appendMention(doc, note, { id: ADA, label: 'Ada', mentionSuggestionChar: '@', by: BO });
    appendMention(doc, note, { id: MOODS, label: 'Moods', mentionSuggestionChar: '#' });

    expect(noteMentions(doc)).toEqual([
      { elementId: note, char: '@', id: ADA, authorId: BO, noteText: 'Ask @Ada #Moods' },
      { elementId: note, char: '#', id: MOODS, authorId: null, noteText: 'Ask @Ada #Moods' },
    ]);
  });

  it('finds none in a note without one, and none outside notes', () => {
    const doc = makeBoardDoc();
    addNote(doc, { text: 'Nothing here @Ada' });
    createElement(doc, {
      type: 'frame',
      x: 0,
      y: 0,
      width: 100,
      height: 100,
      data: { title: '@Ada', color: '#ffffff' },
    });

    expect(noteMentions(doc)).toEqual([]);
  });

  it('leaves out a mention that does not say what it points at', () => {
    const doc = makeBoardDoc();
    const note = addNote(doc, { text: 'Hm ' });
    appendMention(doc, note, { label: 'Nobody', mentionSuggestionChar: '@' });
    appendMention(doc, note, { id: ADA, label: 'Ada', mentionSuggestionChar: '!' });

    expect(noteMentions(doc)).toEqual([]);
  });
});
