import { createBoardDoc } from '@moodynote/board-doc';
import type { BoardId } from '@moodynote/shared-types';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { addNote, readElements, type CanvasElement } from './elements';
import { addFrame, placeChildren } from './frames';
import { Miniature, areaOf, mapOnto } from './miniature';

const BOARD = '11111111-1111-4111-8111-111111111111' as BoardId;

const notesAt = (...corners: { x: number; y: number }[]): CanvasElement[] => {
  const doc = createBoardDoc(BOARD);
  for (const corner of corners) addNote(doc, corner);
  return placeChildren(readElements(doc));
};

const asArrows = (cards: readonly CanvasElement[]): CanvasElement[] =>
  cards.map((card) => ({ ...card, type: 'arrow', x: 5000, y: 5000 }));

describe('the area a drawing in small shows', () => {
  it('holds every card, with room round them', () => {
    expect(areaOf(notesAt({ x: 0, y: 0 }, { x: 780, y: 340 }))).toEqual({
      x: -80,
      y: -80,
      width: 1160,
      height: 660,
    });
  });

  it('holds what it is given beside the cards, a board in view', () => {
    const view = { x: -780, y: 0, width: 500, height: 160 };

    expect(areaOf(notesAt({ x: 0, y: 0 }), view)).toEqual({
      x: -860,
      y: -80,
      width: 1160,
      height: 320,
    });
  });

  it('leaves an arrow out', () => {
    const cards = notesAt({ x: 0, y: 0 });

    expect(areaOf([...cards, ...asArrows(cards)])).toEqual(areaOf(cards));
    expect(areaOf(asArrows(cards))).toBeNull();
  });

  it('is nothing where there are no cards', () => {
    expect(areaOf([])).toBeNull();
  });
});

describe('a rectangle of the board on a drawing in small', () => {
  it('falls where the whole area fits, in the middle', () => {
    const area = { x: -128, y: -64, width: 256, height: 128 };
    const { scale, onMap } = mapOnto(area, { width: 64, height: 44 });

    expect(scale).toBe(0.25);
    expect(onMap(area)).toEqual({ x: 0, y: 6, width: 64, height: 32 });
  });

  it('is never thinner than can be seen', () => {
    const { onMap } = mapOnto({ x: 0, y: 0, width: 4096, height: 4096 }, { width: 64, height: 44 });

    expect(onMap({ x: 0, y: 0, width: 8, height: 8 })).toMatchObject({ width: 1.5, height: 1.5 });
  });
});

describe('cards in small', () => {
  it('are a box each, a frame under what stands on it', () => {
    const doc = createBoardDoc(BOARD);
    addNote(doc, { x: 40, y: 40 });
    addFrame(doc, { x: 0, y: 0 });
    addNote(doc, { x: 300, y: 40 });
    const markup = renderToStaticMarkup(
      <Miniature elements={placeChildren(readElements(doc))} height={44} width={64} />,
    );

    expect(markup.match(/<rect/g)).toHaveLength(3);
    expect(markup.indexOf('fill-opacity="0.5"')).toBeGreaterThan(-1);
    expect(markup.indexOf('fill-opacity="0.5"')).toBeLessThan(markup.indexOf('fill-opacity="1"'));
  });

  it('are nothing at all where there are none', () => {
    expect(renderToStaticMarkup(<Miniature elements={[]} height={44} width={64} />)).toBe('');
  });
});
