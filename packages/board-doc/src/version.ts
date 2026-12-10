import * as Y from 'yjs';
import { getElements } from './document.js';

export const replaceElements = (doc: Y.Doc, from: Y.Doc): void => {
  const target = getElements(doc);
  const source = getElements(from);
  doc.transact(() => {
    for (const id of [...target.keys()]) target.delete(id);
    for (const [id, node] of source) target.set(id, node.clone());
  });
};

export const boardDocOf = (state: Uint8Array): Y.Doc => {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, state);
  return doc;
};

const fingerprint = (value: unknown): string => {
  if (value instanceof Y.Map) {
    const entries = [...(value as Y.Map<unknown>).entries()].sort(([a], [b]) => (a < b ? -1 : 1));
    return `{${entries.map(([key, inner]) => `${JSON.stringify(key)}:${fingerprint(inner)}`).join(',')}}`;
  }
  if (value instanceof Y.Array) {
    return `[${(value as Y.Array<unknown>).toArray().map(fingerprint).join(',')}]`;
  }
  if (value instanceof Y.AbstractType) return JSON.stringify(value.toJSON());
  return JSON.stringify(value) ?? 'undefined';
};

export const changedElementCount = (before: Y.Doc | null, after: Y.Doc): number => {
  const elementsAfter = getElements(after);
  if (before === null) return elementsAfter.size;
  const elementsBefore = getElements(before);
  let changed = 0;
  for (const [id, node] of elementsAfter) {
    const nodeBefore = elementsBefore.get(id);
    if (nodeBefore === undefined || fingerprint(nodeBefore) !== fingerprint(node)) changed += 1;
  }
  for (const id of elementsBefore.keys()) if (!elementsAfter.has(id)) changed += 1;
  return changed;
};
