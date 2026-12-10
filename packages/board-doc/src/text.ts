import * as Y from 'yjs';

type DeltaOp = { insert?: unknown };

export const extractPlainText = (node: Y.XmlFragment | Y.XmlElement | Y.XmlText): string => {
  if (node instanceof Y.XmlText) {
    // Y.XmlText.toString() serialises formatting as XML tags, so the delta is read instead.
    return (node.toDelta() as DeltaOp[])
      .map((op) => (typeof op.insert === 'string' ? op.insert : ''))
      .join('');
  }

  if (node instanceof Y.XmlElement && node.nodeName === 'mention') {
    const triggerCharacter: unknown = node.getAttribute('mentionSuggestionChar');
    const label: unknown = node.getAttribute('label');
    return typeof triggerCharacter === 'string' && typeof label === 'string'
      ? `${triggerCharacter}${label}`
      : '';
  }

  if (node instanceof Y.XmlElement && node.nodeName === 'hardBreak') return '\n';

  const children = node.toArray();
  const parts = children.map((child) =>
    child instanceof Y.XmlText || child instanceof Y.XmlElement ? extractPlainText(child) : '',
  );

  return children.some(isInline) ? parts.join('') : parts.join('\n');
};

const INLINE_NODES = new Set(['mention', 'hardBreak']);

const isInline = (node: unknown): boolean =>
  node instanceof Y.XmlText || (node instanceof Y.XmlElement && INLINE_NODES.has(node.nodeName));

/** The fragment must already be in a document, so the inserted nodes join its transaction. */
export const seedParagraphs = (fragment: Y.XmlFragment, text: string): void => {
  const paragraphs = text.split('\n').map((line) => {
    const paragraph = new Y.XmlElement('paragraph');
    if (line.length > 0) paragraph.insert(0, [new Y.XmlText(line)]);
    return paragraph;
  });
  fragment.insert(0, paragraphs);
};
