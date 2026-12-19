export type Point = { x: number; y: number };
export type Size = { width: number; height: number };
export type Bounds = { left: number; top: number; width: number; height: number };

// In board units.
export const GRID_SPACING = 24;

export const snappedToGrid = (value: number): number =>
  Math.round(value / GRID_SPACING) * GRID_SPACING;

export const gridPlacements = (sizes: readonly Size[], start: Point, gap: number): Point[] => {
  const columns = Math.max(1, Math.ceil(Math.sqrt(sizes.length)));
  const placements: Point[] = [];

  let x = start.x;
  let y = start.y;
  let rowTallest = 0;
  sizes.forEach((size, index) => {
    if (index > 0 && index % columns === 0) {
      x = start.x;
      y += rowTallest + gap;
      rowTallest = 0;
    }
    placements.push({ x, y });
    x += size.width + gap;
    rowTallest = Math.max(rowTallest, size.height);
  });

  return placements;
};
export type Viewport = { x: number; y: number; scale: number };
// In board coordinates.
export type Rect = Point & Size;
export const ANCHOR_SIDES = ['top', 'right', 'bottom', 'left'] as const;
export type AnchorSide = (typeof ANCHOR_SIDES)[number];

export const SIDE_NORMAL: Record<AnchorSide, Point> = {
  top: { x: 0, y: -1 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

// A side is null for an end attached to no card.
export type Ends = {
  from: Point;
  to: Point;
  fromSide?: AnchorSide | null;
  toSide?: AnchorSide | null;
  loopAround?: Rect | null;
};

export const DRAG_THRESHOLD_PX = 4;

export const toBoardPoint = (bounds: Bounds, viewport: Viewport, screenPoint: Point): Point => ({
  x: (screenPoint.x - bounds.left - viewport.x) / viewport.scale,
  y: (screenPoint.y - bounds.top - viewport.y) / viewport.scale,
});

export const isOverCanvas = (bounds: Bounds, point: Point): boolean =>
  point.x >= bounds.left &&
  point.x <= bounds.left + bounds.width &&
  point.y >= bounds.top &&
  point.y <= bounds.top + bounds.height;

export const draggedRect = (bounds: Bounds, viewport: Viewport, from: Point, to: Point): Rect => {
  const a = toBoardPoint(bounds, viewport, from);
  const b = toBoardPoint(bounds, viewport, to);

  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  };
};

export const draggedBounds = (bounds: Bounds, from: Point, to: Point): Bounds => ({
  left: Math.min(from.x, to.x) - bounds.left,
  top: Math.min(from.y, to.y) - bounds.top,
  width: Math.abs(from.x - to.x),
  height: Math.abs(from.y - to.y),
});

const PANEL_ANCHOR_GAP_PX = 12;
const PANEL_EDGE_MARGIN_PX = 8;

export const panelPlacement = (
  anchor: Bounds,
  panel: Size,
  surface: Size,
): { left: number; top: number; onScreen: boolean } => {
  const centred = anchor.left + anchor.width / 2 - panel.width / 2;
  const rightmost = surface.width - panel.width - PANEL_EDGE_MARGIN_PX;

  const above = anchor.top - PANEL_ANCHOR_GAP_PX - panel.height;
  const below = anchor.top + anchor.height + PANEL_ANCHOR_GAP_PX;
  const lowest = surface.height - panel.height - PANEL_EDGE_MARGIN_PX;

  return {
    left: Math.max(PANEL_EDGE_MARGIN_PX, Math.min(centred, rightmost)),
    top: Math.max(
      PANEL_EDGE_MARGIN_PX,
      above >= PANEL_EDGE_MARGIN_PX ? above : Math.min(below, lowest),
    ),
    // A surface of width 0 is not measured yet: true lets the panel render so it can be measured.
    onScreen:
      surface.width === 0 ||
      (anchor.left < surface.width &&
        anchor.top < surface.height &&
        anchor.left + anchor.width > 0 &&
        anchor.top + anchor.height > 0),
  };
};

export const sidePanelPlacement = (
  anchor: Bounds,
  panel: Size,
  surface: Size,
  reservedBottom = 0,
): { left: number; top: number; onScreen: boolean } => {
  const right = anchor.left + anchor.width + PANEL_ANCHOR_GAP_PX;
  const left = anchor.left - PANEL_ANCHOR_GAP_PX - panel.width;
  const rightmost = surface.width - panel.width - PANEL_EDGE_MARGIN_PX;
  const lowest = surface.height - reservedBottom - panel.height - PANEL_EDGE_MARGIN_PX;

  return {
    left:
      right <= rightmost
        ? right
        : left >= PANEL_EDGE_MARGIN_PX
          ? left
          : Math.max(PANEL_EDGE_MARGIN_PX, rightmost),
    top: Math.max(PANEL_EDGE_MARGIN_PX, Math.min(anchor.top, lowest)),
    onScreen: panelPlacement(anchor, panel, surface).onScreen,
  };
};

export const overlaps = (a: Rect, b: Rect): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

export const placementFor = (
  bounds: Bounds,
  viewport: Viewport,
  size: Size,
  drop: Point | null,
): Point | null => {
  if (drop !== null && !isOverCanvas(bounds, drop)) return null;

  const target = drop ?? {
    x: bounds.left + bounds.width / 2,
    y: bounds.top + bounds.height / 2,
  };
  const centre = toBoardPoint(bounds, viewport, target);

  return { x: centre.x - size.width / 2, y: centre.y - size.height / 2 };
};

const MIN_CASCADE_SPOTS = 4;

/** How far from the middle the next of a row of clicked elements lands, so that none leaves the view. */
export const cascadeOffset = (
  placedCount: number,
  step: number,
  bounds: Bounds,
  viewport: Viewport,
  size: Size,
): number => {
  const roomAcross = (bounds.width / viewport.scale - size.width) / 2;
  const roomDown = (bounds.height / viewport.scale - size.height) / 2;
  const spotsInView = Math.floor(Math.min(roomAcross, roomDown) / step) + 1;

  return (placedCount % Math.max(MIN_CASCADE_SPOTS, spotsInView)) * step;
};

// When the rect is larger than the surface, its left and top edges are the ones kept in view.
export const panToReveal = (
  view: Viewport,
  surface: Size,
  rect: Rect,
  margin: number,
): Viewport => {
  const shift = (start: number, length: number, room: number): number => {
    const end = start + length;
    if (end > room - margin) return Math.max(room - margin - end, margin - start);
    if (start < margin) return margin - start;
    return 0;
  };
  const dx = shift(rect.x * view.scale + view.x, rect.width * view.scale, surface.width);
  const dy = shift(rect.y * view.scale + view.y, rect.height * view.scale, surface.height);
  return dx === 0 && dy === 0 ? view : { ...view, x: view.x + dx, y: view.y + dy };
};
