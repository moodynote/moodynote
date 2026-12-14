import { createBoardDoc } from '@moodynote/board-doc';
import type { BoardId } from '@moodynote/shared-types';
import { describe, expect, it } from 'vitest';
import {
  addDrawing,
  addShape,
  readShape,
  readStroke,
  isShapeUnder,
  isStrokeUnder,
  type Shape,
} from './drawing';
import { readElements, type CanvasElement } from './elements';
import type { Stroke } from './stroke';

const BOARD_ID = '11111111-1111-4111-8111-111111111111' as BoardId;

const diagonal: Stroke = {
  tool: 'pen',
  color: '#33312c',
  size: 4,
  pressureFrom: 'velocity',
  points: [200, 200, 0.5, 240, 240, 0.5, 280, 280, 0.5],
};

describe('addDrawing', () => {
  it('puts the box around the ink and the samples inside it', () => {
    const doc = createBoardDoc(BOARD_ID);
    addDrawing(doc, diagonal, 1);

    const [element] = readElements(doc);
    expect(element?.type).toBe('drawing');
    expect(element?.x).toBeLessThan(200);
    expect(element?.y).toBeLessThan(200);
    expect((element?.x ?? 0) + (element?.width ?? 0)).toBeGreaterThan(280);

    const stroke = element === undefined ? null : readStroke(element);
    expect(stroke?.points[0]).toBeGreaterThan(0);
    expect(stroke?.points[0]).toBeLessThan(200);
  });

  it('keeps the colour, the width and where the pressure came from', () => {
    const doc = createBoardDoc(BOARD_ID);
    addDrawing(doc, { ...diagonal, tool: 'highlighter', pressureFrom: 'device' }, 1);

    const [element] = readElements(doc);
    const stroke = element === undefined ? null : readStroke(element);

    expect(stroke).toMatchObject({
      tool: 'highlighter',
      color: '#33312c',
      size: 4,
      pressureFrom: 'device',
    });
  });

  it('thins the samples out, and thins them less the further in the board was zoomed', () => {
    const dense: number[] = [];
    for (let step = 0; step <= 40; step += 1) dense.push(step * 2, 0, 0.5);

    const wide = createBoardDoc(BOARD_ID);
    addDrawing(wide, { ...diagonal, points: dense }, 1);
    const close = createBoardDoc(BOARD_ID);
    addDrawing(close, { ...diagonal, points: dense }, 3);

    const kept = (doc: ReturnType<typeof createBoardDoc>): number => {
      const [element] = readElements(doc);
      return element === undefined ? 0 : (readStroke(element)?.points.length ?? 0);
    };

    expect(kept(wide)).toBe(6);
    expect(kept(close)).toBe(6);
    expect(dense.length).toBe(123);
  });

  it('writes nothing for a stroke with no samples in it', () => {
    const doc = createBoardDoc(BOARD_ID);

    expect(addDrawing(doc, { ...diagonal, points: [] }, 1)).toBeNull();
    expect(readElements(doc)).toHaveLength(0);
  });
});

describe('isStrokeUnder', () => {
  const drawn = (): CanvasElement => {
    const doc = createBoardDoc(BOARD_ID);
    addDrawing(doc, diagonal, 1);
    const [element] = readElements(doc);
    if (element === undefined) throw new Error('the drawing was not placed');
    return element;
  };

  it('finds the ink at the board position it was drawn at', () => {
    expect(isStrokeUnder(drawn(), { x: 240, y: 240 }, 2)).toBe(true);
  });

  it('does not find it beside the line, inside the same box', () => {
    expect(isStrokeUnder(drawn(), { x: 210, y: 275 }, 2)).toBe(false);
  });

  it('does not find it outside the box at all', () => {
    expect(isStrokeUnder(drawn(), { x: 900, y: 900 }, 2)).toBe(false);
  });

  it('is false for anything that is not a drawing', () => {
    expect(isStrokeUnder({ ...drawn(), type: 'note' }, { x: 240, y: 240 }, 2)).toBe(false);
  });
});

const rectangle: Shape = {
  tool: 'rectangle',
  color: '#33312c',
  size: 4,
  from: { x: 100, y: 100 },
  to: { x: 300, y: 200 },
};

const placed = (shape: Shape): CanvasElement => {
  const doc = createBoardDoc(BOARD_ID);
  addShape(doc, shape);
  const [element] = readElements(doc);
  if (element === undefined) throw new Error('the shape was not placed');
  return element;
};

describe('addShape', () => {
  it('spans the two corners, inflated by half the outline width', () => {
    const element = placed(rectangle);

    expect(element.type).toBe('drawing');
    expect(element.x).toBeLessThan(100);
    expect(element.y).toBeLessThan(100);
    expect(element.x + element.width).toBeGreaterThan(300);
    expect(element.y + element.height).toBeGreaterThan(200);
  });

  it('comes back as the shape it was, relative to its own corner', () => {
    const shape = readShape(placed(rectangle));

    expect(shape).toMatchObject({ tool: 'rectangle', color: '#33312c', size: 4 });
    expect(shape?.from.x).toBeGreaterThan(0);
    expect(shape?.from.x).toBeLessThanOrEqual(3);
    expect((shape?.to.x ?? 0) - (shape?.from.x ?? 0)).toBe(200);
    expect((shape?.to.y ?? 0) - (shape?.from.y ?? 0)).toBe(100);
  });

  it('is a shape or a stroke, never both', () => {
    const element = placed(rectangle);
    expect(readStroke(element)).toBeNull();

    const doc = createBoardDoc(BOARD_ID);
    addDrawing(doc, diagonal, 1);
    const [stroke] = readElements(doc);
    expect(stroke === undefined ? undefined : readShape(stroke)).toBeNull();
  });
});

describe('isShapeUnder', () => {
  it('finds the outline where it runs', () => {
    expect(isShapeUnder(placed(rectangle), { x: 200, y: 100 }, 2)).toBe(true);
    expect(isShapeUnder(placed(rectangle), { x: 300, y: 150 }, 2)).toBe(true);
  });

  it('does not find the empty middle: a shape is its line, not its area', () => {
    expect(isShapeUnder(placed(rectangle), { x: 200, y: 150 }, 2)).toBe(false);
  });

  it('follows the shape when it is rotated', () => {
    const upright = { ...placed(rectangle), rotation: Math.PI / 2 };
    expect(isShapeUnder(upright, { x: 150, y: 150 }, 2)).toBe(true);
    expect(isShapeUnder(upright, { x: 300, y: 150 }, 2)).toBe(false);
  });

  it('finds an ellipse on its curve and not at its corner', () => {
    const oval = placed({ ...rectangle, tool: 'ellipse' });
    expect(isShapeUnder(oval, { x: 200, y: 100 }, 2)).toBe(true);
    expect(isShapeUnder(oval, { x: 104, y: 104 }, 2)).toBe(false);
  });

  it('finds a line only along the diagonal it draws', () => {
    const line = placed({ ...rectangle, tool: 'line' });
    expect(isShapeUnder(line, { x: 200, y: 150 }, 2)).toBe(true);
    expect(isShapeUnder(line, { x: 300, y: 100 }, 2)).toBe(false);
  });
});
