import type { ElementType } from '@moodynote/shared-types';

export type Size = { width: number; height: number };

export const MIN_ELEMENT_SIDE = 80;

export const CONTAINER_SIZE: Size = { width: 200, height: 150 };

export const PORTAL_PICTURE_HEIGHT = 112;

export const LINK_SIZE: Size = { width: 280, height: 220 };

const LINK_MIN_SIZE: Size = { width: LINK_SIZE.width / 2, height: LINK_SIZE.height / 2 };

export const FILE_SIZE: Size = { width: 200, height: 240 };
export const FILE_MIN_SIZE: Size = { width: FILE_SIZE.width / 2, height: FILE_SIZE.height / 2 };

export const VIDEO_SIZE: Size = { width: 320, height: 220 };

export const STICKER_MIN_SIZE: Size = { width: 32, height: 32 };

export type SizingPolicy =
  | { kind: 'content' }
  | { kind: 'aspect'; ratio: number; floor?: Size }
  | { kind: 'fixed'; size: Size }
  // Not resizable: the box follows a stroke's ink or an arrow's two ends.
  | { kind: 'intrinsic' };

export const sizingPolicy = (type: ElementType, natural: Size | null): SizingPolicy => {
  if (type === 'container') return { kind: 'fixed', size: CONTAINER_SIZE };
  if (type === 'drawing' || type === 'arrow') return { kind: 'intrinsic' };
  if (type === 'link') {
    return { kind: 'aspect', ratio: LINK_SIZE.width / LINK_SIZE.height, floor: LINK_MIN_SIZE };
  }
  if (type === 'sticker') {
    const ratio = natural === null ? 1 : natural.width / natural.height;
    return { kind: 'aspect', ratio, floor: STICKER_MIN_SIZE };
  }
  if (type === 'color_swatch' && natural !== null && natural.height > 0) {
    return {
      kind: 'aspect',
      ratio: natural.width / natural.height,
      floor: { width: natural.width / 2, height: natural.height / 2 },
    };
  }
  if (type === 'video') {
    return {
      kind: 'aspect',
      ratio: VIDEO_SIZE.width / VIDEO_SIZE.height,
      floor: { width: VIDEO_SIZE.width / 2, height: VIDEO_SIZE.height / 2 },
    };
  }
  if (type === 'file') {
    return { kind: 'aspect', ratio: FILE_SIZE.width / FILE_SIZE.height, floor: FILE_MIN_SIZE };
  }

  // An image still uploading has no dimensions yet.
  if (type === 'image' && natural !== null && natural.height > 0) {
    return { kind: 'aspect', ratio: natural.width / natural.height };
  }

  return { kind: 'content' };
};

export const isResizable = (policy: SizingPolicy): boolean =>
  policy.kind !== 'fixed' && policy.kind !== 'intrinsic';

const projectOntoRatio = (requested: Size, ratio: number): Size => {
  // The point of the line height = width / ratio closest to the requested size.
  const width = (ratio * (requested.width * ratio + requested.height)) / (ratio * ratio + 1);
  return { width, height: width / ratio };
};

const roundSize = (size: Size): Size => ({
  width: Math.round(size.width),
  height: Math.round(size.height),
});

export const clampSize = (
  policy: SizingPolicy,
  requested: Size,
  contentMin: Size = { width: 0, height: 0 },
): Size => {
  if (policy.kind === 'fixed') return { ...policy.size };
  if (policy.kind === 'intrinsic') return roundSize(requested);

  if (policy.kind === 'aspect') {
    const wanted = { width: Math.max(requested.width, 1), height: Math.max(requested.height, 1) };
    const onRatio = projectOntoRatio(wanted, policy.ratio);
    const floor = policy.floor ?? { width: MIN_ELEMENT_SIDE, height: MIN_ELEMENT_SIDE };
    const lift = Math.max(1, floor.width / onRatio.width, floor.height / onRatio.height);
    return roundSize({ width: onRatio.width * lift, height: onRatio.height * lift });
  }

  return roundSize({
    width: Math.max(requested.width, contentMin.width, MIN_ELEMENT_SIDE),
    height: Math.max(requested.height, contentMin.height, MIN_ELEMENT_SIDE),
  });
};

// A floor of zero on an axis means no shrink has been stopped there.
export type ResizeWalk = { size: Size; lastFittingSize: Size; floor: Size };

export const startResize = (from: Size): ResizeWalk => ({
  size: from,
  lastFittingSize: from,
  floor: { width: 0, height: 0 },
});

export const stepResize = (
  policy: SizingPolicy,
  walk: ResizeWalk,
  asked: Size,
  measurement: {
    overflowing: boolean;
    isFresh?: boolean;
    hardMinimum?: Size | null;
  },
): ResizeWalk => {
  const { isFresh = true, hardMinimum } = measurement;
  const overflowing = policy.kind === 'content' && measurement.overflowing;
  const lastFittingSize = overflowing || !isFresh ? walk.lastFittingSize : walk.size;
  const raisedFloor = overflowing
    ? {
        width: Math.max(walk.floor.width, walk.lastFittingSize.width),
        height: Math.max(walk.floor.height, walk.lastFittingSize.height),
      }
    : walk.floor;
  const floor = {
    width: asked.width > raisedFloor.width ? 0 : raisedFloor.width,
    height: asked.height > raisedFloor.height ? 0 : raisedFloor.height,
  };

  const size = clampSize(
    policy,
    { width: Math.max(asked.width, floor.width), height: Math.max(asked.height, floor.height) },
    hardMinimum ?? undefined,
  );

  return { size, lastFittingSize, floor };
};

/** Null when the element already fits its content or is not sized by it. */
export const growthToFit = (policy: SizingPolicy, current: Size, contentMin: Size): Size | null => {
  if (policy.kind !== 'content') return null;

  const width = Math.max(current.width, contentMin.width);
  const height = Math.max(current.height, contentMin.height);
  return width > current.width || height > current.height ? roundSize({ width, height }) : null;
};
