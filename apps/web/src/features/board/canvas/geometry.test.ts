import { describe, expect, it } from 'vitest';
import {
  draggedBounds,
  draggedRect,
  gridPlacements,
  isOverCanvas,
  overlaps,
  panelPlacement,
  sidePanelPlacement,
  cascadeOffset,
  placementFor,
  panToReveal,
  toBoardPoint,
  type Bounds,
} from './geometry';

const BOUNDS: Bounds = { left: 40, top: 20, width: 1000, height: 800 };
const SIZE = { width: 220, height: 160 };

describe('gridPlacements', () => {
  const square = { width: 100, height: 100 };
  const start = { x: 10, y: 20 };

  it('lays four out as two rows of two', () => {
    expect(gridPlacements([square, square, square, square], start, 16)).toEqual([
      { x: 10, y: 20 },
      { x: 126, y: 20 },
      { x: 10, y: 136 },
      { x: 126, y: 136 },
    ]);
  });

  it('gives the next row the height of the tallest in the one above', () => {
    const tall = { width: 100, height: 300 };
    const spots = gridPlacements([square, tall, square, square], start, 16);
    expect(spots[2]).toEqual({ x: 10, y: 336 });
  });

  it('leaves a single image exactly at the start', () => {
    expect(gridPlacements([square], start, 16)).toEqual([{ x: 10, y: 20 }]);
  });
});

describe('toBoardPoint', () => {
  it('subtracts the surface origin and the pan', () => {
    expect(toBoardPoint(BOUNDS, { x: 100, y: 50, scale: 1 }, { x: 240, y: 170 })).toEqual({
      x: 100,
      y: 100,
    });
  });

  it('divides by the zoom, so a point is where it is drawn and not where it would be at 100%', () => {
    expect(toBoardPoint(BOUNDS, { x: 0, y: 0, scale: 0.5 }, { x: 540, y: 420 })).toEqual({
      x: 1000,
      y: 800,
    });
  });
});

describe('placementFor', () => {
  it('centres a clicked element on the middle of the view', () => {
    const at = placementFor(BOUNDS, { x: 0, y: 0, scale: 1 }, SIZE, null);
    expect(at).toEqual({ x: 500 - SIZE.width / 2, y: 400 - SIZE.height / 2 });
  });

  it('centres a clicked element in board units when zoomed out', () => {
    const at = placementFor(BOUNDS, { x: 0, y: 0, scale: 0.5 }, SIZE, null);
    expect(at).toEqual({ x: 1000 - SIZE.width / 2, y: 800 - SIZE.height / 2 });
  });

  it('centres on the drop point in board units at any zoom', () => {
    const viewport = { x: 0, y: 0, scale: 0.5 };
    const drop = { x: BOUNDS.left + 500, y: BOUNDS.top + 400 };

    const at = placementFor(BOUNDS, viewport, SIZE, drop);

    expect(at).toEqual({ x: 1000 - SIZE.width / 2, y: 800 - SIZE.height / 2 });

    const centreOnScreen = (at?.x ?? 0) * viewport.scale + (SIZE.width * viewport.scale) / 2;
    expect(centreOnScreen).toBe(500);
  });

  it('places nothing when the release was outside the canvas', () => {
    expect(placementFor(BOUNDS, { x: 0, y: 0, scale: 1 }, SIZE, { x: 60, y: 5 })).toBeNull();
  });
});

describe('cascadeOffset', () => {
  const phone: Bounds = { left: 0, top: 60, width: 390, height: 640 };
  const offsets = (count: number, bounds: Bounds, scale: number, size = SIZE) =>
    Array.from({ length: count }, (_, placed) =>
      cascadeOffset(placed, 24, bounds, { x: 0, y: 0, scale }, size),
    );

  it('starts again from the middle before a card leaves the view', () => {
    expect(offsets(6, phone, 1)).toEqual([0, 24, 48, 72, 0, 24]);
  });

  it('goes further where there is more room', () => {
    expect(Math.max(...offsets(40, BOUNDS, 1))).toBe(312);
    expect(Math.max(...offsets(60, phone, 0.5))).toBe(264);
  });

  it('still moves a card larger than the view', () => {
    expect(offsets(5, phone, 1, { width: 640, height: 420 })).toEqual([0, 24, 48, 72, 0]);
  });
});

describe('draggedRect', () => {
  it('is the same box whichever corner the drag started from', () => {
    const viewport = { x: 0, y: 0, scale: 1 };
    const corner = { x: BOUNDS.left + 100, y: BOUNDS.top + 100 };
    const opposite = { x: BOUNDS.left + 300, y: BOUNDS.top + 250 };

    expect(draggedRect(BOUNDS, viewport, corner, opposite)).toEqual({
      x: 100,
      y: 100,
      width: 200,
      height: 150,
    });
    expect(draggedRect(BOUNDS, viewport, opposite, corner)).toEqual(
      draggedRect(BOUNDS, viewport, corner, opposite),
    );
  });

  it('is measured in board units, so what it catches does not depend on the zoom', () => {
    const drag = draggedRect(
      BOUNDS,
      { x: 0, y: 0, scale: 0.5 },
      { x: BOUNDS.left, y: BOUNDS.top },
      { x: BOUNDS.left + 200, y: BOUNDS.top + 200 },
    );

    expect(drag).toEqual({ x: 0, y: 0, width: 400, height: 400 });
  });
});

describe('draggedBounds', () => {
  it('is the drag in screen pixels, relative to the surface', () => {
    expect(
      draggedBounds(BOUNDS, { x: BOUNDS.left + 300, y: BOUNDS.top + 250 }, { x: 140, y: 120 }),
    ).toEqual({ left: 100, top: 100, width: 200, height: 150 });
  });
});

describe('panelPlacement', () => {
  const surface = { width: 1000, height: 800 };
  const panel = { width: 200, height: 40 };

  it('centres it above what it points at', () => {
    const at = panelPlacement({ left: 400, top: 300, width: 100, height: 100 }, panel, surface);

    expect(at).toEqual({ left: 350, top: 248, onScreen: true });
  });

  it('puts it underneath when there is no room above', () => {
    const at = panelPlacement({ left: 400, top: 10, width: 100, height: 100 }, panel, surface);

    expect(at).toEqual({ left: 350, top: 122, onScreen: true });
  });

  it('is off screen once none of its anchor can be seen', () => {
    expect(
      panelPlacement({ left: -300, top: 300, width: 100, height: 100 }, panel, surface),
    ).toHaveProperty('onScreen', false);
    expect(
      panelPlacement({ left: 400, top: 900, width: 100, height: 100 }, panel, surface),
    ).toHaveProperty('onScreen', false);
  });

  it('is on screen while any sliver of it still is', () => {
    expect(
      panelPlacement({ left: -99, top: 300, width: 100, height: 100 }, panel, surface),
    ).toHaveProperty('onScreen', true);
  });

  it('answers on screen while nothing is known about the surface', () => {
    expect(
      panelPlacement({ left: -300, top: 300, width: 100, height: 100 }, panel, {
        width: 0,
        height: 0,
      }),
    ).toHaveProperty('onScreen', true);
  });

  it('holds it inside the left and right edges', () => {
    expect(panelPlacement({ left: 0, top: 300, width: 40, height: 40 }, panel, surface).left).toBe(
      8,
    );
    expect(
      panelPlacement({ left: 960, top: 300, width: 40, height: 40 }, panel, surface).left,
    ).toBe(792);
  });

  it('keeps it on screen when there is no room either above or below', () => {
    const tall = { left: 400, top: 0, width: 100, height: 790 };

    expect(panelPlacement(tall, panel, surface).top).toBe(752);
  });
});

describe('overlaps', () => {
  const element = { x: 0, y: 0, width: 100, height: 100 };

  it('is true for a box that only clips a corner', () => {
    expect(overlaps({ x: 90, y: 90, width: 50, height: 50 }, element)).toBe(true);
  });

  it('is false for a box that only touches an edge', () => {
    expect(overlaps({ x: 100, y: 0, width: 50, height: 50 }, element)).toBe(false);
  });

  it('is false when they miss on one axis only', () => {
    expect(overlaps({ x: 0, y: 200, width: 100, height: 100 }, element)).toBe(false);
  });
});

describe('isOverCanvas', () => {
  it('counts the edges as inside', () => {
    expect(isOverCanvas(BOUNDS, { x: 40, y: 20 })).toBe(true);
    expect(isOverCanvas(BOUNDS, { x: 1040, y: 820 })).toBe(true);
    expect(isOverCanvas(BOUNDS, { x: 1041, y: 820 })).toBe(false);
  });
});

describe('sidePanelPlacement', () => {
  const surface = { width: 1000, height: 800 };
  const panel = { width: 300, height: 400 };

  it('sits to the right of the card, level with its top, when there is room', () => {
    const at = sidePanelPlacement({ left: 100, top: 200, width: 200, height: 150 }, panel, surface);
    expect(at).toMatchObject({ left: 312, top: 200, onScreen: true });
  });

  it('goes to the left when the right has no room', () => {
    const at = sidePanelPlacement({ left: 600, top: 200, width: 200, height: 150 }, panel, surface);
    expect(at.left).toBe(600 - 12 - 300);
  });

  it('keeps clear of what sits at the foot of the view', () => {
    const at = sidePanelPlacement(
      { left: 100, top: 600, width: 200, height: 150 },
      panel,
      surface,
      96,
    );
    expect(at.top).toBe(800 - 96 - 400 - 8);
  });

  it('stays inside the view on both axes when neither side has room', () => {
    const at = sidePanelPlacement({ left: 50, top: 600, width: 900, height: 150 }, panel, surface);
    expect(at).toMatchObject({ left: 1000 - 300 - 8, top: 800 - 400 - 8 });
  });
});

describe('panToReveal', () => {
  const SURFACE = { width: 1000, height: 800 };
  const VIEW = { x: 0, y: 0, scale: 1 };

  it('leaves a view that already shows the whole rect', () => {
    expect(panToReveal(VIEW, SURFACE, { x: 200, y: 200, width: 220, height: 160 }, 96)).toBe(VIEW);
  });

  it('moves just enough, at the same zoom, to bring it in past the margin', () => {
    expect(panToReveal(VIEW, SURFACE, { x: 900, y: 700, width: 220, height: 160 }, 96)).toEqual({
      x: -216,
      y: -156,
      scale: 1,
    });
    expect(panToReveal(VIEW, SURFACE, { x: -300, y: 0, width: 220, height: 160 }, 96)).toEqual({
      x: 396,
      y: 96,
      scale: 1,
    });
  });

  it('measures on screen, so a zoomed view moves by screen pixels', () => {
    const view = { x: 0, y: 0, scale: 0.5 };
    expect(panToReveal(view, SURFACE, { x: 1800, y: 200, width: 220, height: 160 }, 96)).toEqual({
      x: -106,
      y: 0,
      scale: 0.5,
    });
  });

  it('keeps the left and top edges when the rect is larger than the surface', () => {
    expect(panToReveal(VIEW, SURFACE, { x: 500, y: 0, width: 2000, height: 100 }, 96)).toEqual({
      x: -404,
      y: 96,
      scale: 1,
    });
  });
});
