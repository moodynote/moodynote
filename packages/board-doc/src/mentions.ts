import * as Y from 'yjs';
import { asDataMap, getElements } from './document.js';
import { ELEMENT_FIELD, NOTE_TEXT_FIELD } from './schema.js';
import { extractPlainText } from './text.js';

export type NoteMention = {
  elementId: string;
  char: '@' | '#';
  id: string;
  /** Null when the mention does not record one. */
  authorId: string | null;
  noteText: string;
};

const forEachMention = (node: Y.XmlFragment, onMention: (mention: Y.XmlElement) => void): void => {
  for (const child of node.toArray()) {
    if (!(child instanceof Y.XmlElement)) continue;
    if (child.nodeName === 'mention') onMention(child);
    else forEachMention(child, onMention);
  }
};

export const noteMentions = (doc: Y.Doc): NoteMention[] => {
  const mentions: NoteMention[] = [];
  for (const [elementId, node] of getElements(doc).entries()) {
    if (node.get(ELEMENT_FIELD.type) !== 'note') continue;
    const fragment = asDataMap(node.get(ELEMENT_FIELD.data))?.get(NOTE_TEXT_FIELD);
    if (!(fragment instanceof Y.XmlFragment)) continue;
    let noteText: string | null = null;
    forEachMention(fragment, (mention) => {
      const char: unknown = mention.getAttribute('mentionSuggestionChar');
      const id: unknown = mention.getAttribute('id');
      const by: unknown = mention.getAttribute('by');
      if ((char !== '@' && char !== '#') || typeof id !== 'string') return;
      noteText ??= extractPlainText(fragment).trim();
      mentions.push({
        elementId,
        char,
        id,
        authorId: typeof by === 'string' ? by : null,
        noteText,
      });
    });
  }
  return mentions;
};
