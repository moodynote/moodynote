import type { ElementId, ElementType, TrashedCard } from '@moodynote/shared-types';
import type * as Y from 'yjs';
import { createElement, getElementNode, getNoteText, type ElementInit } from './element.js';
import { writeRichText } from './rich-text.js';

export const restoreCards = (
  doc: Y.Doc,
  cards: readonly TrashedCard[],
  trash: readonly TrashedCard[] = cards,
): ElementId[] => {
  const trashedCardsById = new Map(trash.map((card) => [card.id, card]));
  const framesFirst = [...cards].sort(
    (a, b) => Number(a.type !== 'frame') - Number(b.type !== 'frame'),
  );
  const restored: ElementId[] = [];

  doc.transact(() => {
    for (const card of framesFirst) {
      if (getElementNode(doc, card.id) !== null) continue;
      const parent = card.parentElementId;
      const isParentOnBoard = parent !== null && getElementNode(doc, parent) !== null;
      const frame = parent !== null && !isParentOnBoard ? trashedCardsById.get(parent) : undefined;

      createElement(doc, {
        id: card.id,
        type: card.type,
        x: card.x + (frame?.x ?? 0),
        y: card.y + (frame?.y ?? 0),
        width: card.width,
        height: card.height,
        rotation: card.rotation,
        parentId: isParentOnBoard ? parent : null,
        locked: card.locked,
        tags: card.tags,
        data: card.data,
        // Null content means a note stored without formatting: only its words come back.
        text: card.type === 'note' && card.content === null ? card.label : '',
      } as unknown as ElementInit<ElementType>);

      if (card.type === 'note' && card.content !== null) {
        const fragment = getNoteText(doc, card.id);
        if (fragment !== null) writeRichText(fragment, card.content);
      }
      restored.push(card.id);
    }
  });
  return restored;
};
