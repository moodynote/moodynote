import type { RichTextNode, RichTextOp } from '@moodynote/shared-types';
import * as Y from 'yjs';

type DeltaOp = { insert?: unknown; attributes?: Record<string, unknown> };

const toRichTextNodes = (node: unknown): RichTextNode[] => {
  if (node instanceof Y.XmlElement) {
    return [
      {
        element: node.nodeName,
        attributes: node.getAttributes(),
        children: node.toArray().flatMap(toRichTextNodes),
      },
    ];
  }
  if (node instanceof Y.XmlText) {
    const ops = (node.toDelta() as DeltaOp[]).flatMap((op): RichTextOp[] =>
      typeof op.insert !== 'string'
        ? []
        : [
            op.attributes === undefined
              ? { insert: op.insert }
              : { insert: op.insert, attributes: op.attributes },
          ],
    );
    return [{ text: ops }];
  }
  return [];
};

export const richTextOf = (fragment: Y.XmlFragment): RichTextNode[] =>
  fragment.toArray().flatMap(toRichTextNodes);

const insertInto = (parent: Y.XmlFragment | Y.XmlElement, nodes: readonly RichTextNode[]): void => {
  for (const node of nodes) {
    if ('element' in node) {
      const element = new Y.XmlElement(node.element);
      // Yjs keeps what is written in order only once the type is in a document.
      parent.insert(parent.length, [element]);
      for (const [key, value] of Object.entries(node.attributes)) {
        element.setAttribute(key, value as string);
      }
      insertInto(element, node.children);
    } else {
      const text = new Y.XmlText();
      parent.insert(parent.length, [text]);
      text.applyDelta(node.text);
    }
  }
};

/** The fragment must already be in a document, inside the caller's transaction. */
export const writeRichText = (fragment: Y.XmlFragment, nodes: readonly RichTextNode[]): void => {
  if (fragment.length > 0) fragment.delete(0, fragment.length);
  insertInto(fragment, nodes);
};
