import { asDataMap, createElement, ELEMENT_FIELD, updateElement } from '@moodynote/board-doc';
import type { AssetId, ElementId } from '@moodynote/shared-types';
import type * as Y from 'yjs';
import { setElementData, type CanvasElement } from './elements';
import type { Point } from './geometry';
import type { Size } from './sizing';

export const SWATCH_STRIPE: Size = { width: 64, height: 160 };

export const SWATCH_MAX = 12;

export const EXTRACTED_COUNT = 5;

export const DEFAULT_SWATCH_COLOR = '#8a8f96';

export type Swatch = { colors: string[]; sourceAssetId: AssetId | null };

const HEX = /^#[0-9a-f]{6}$/i;

export const swatchLayout = (count: number): Size => ({
  width: SWATCH_STRIPE.width * Math.max(count, 3),
  height: SWATCH_STRIPE.height,
});

export const readSwatch = (element: CanvasElement): Swatch | null => {
  if (element.type !== 'color_swatch') return null;
  const data = asDataMap(element.node.get(ELEMENT_FIELD.data));
  const colors = data?.get('colors');
  if (!Array.isArray(colors)) return null;
  const usable = colors.filter(
    (color): color is string => typeof color === 'string' && HEX.test(color),
  );
  if (usable.length === 0) return null;
  const source = data?.get('sourceAssetId');
  return {
    colors: usable.slice(0, SWATCH_MAX),
    sourceAssetId: typeof source === 'string' ? (source as AssetId) : null,
  };
};

export const addSwatch = (
  doc: Y.Doc,
  position: Point,
  colors: readonly string[],
  sourceAssetId: AssetId | null,
): ElementId => {
  const size = swatchLayout(colors.length);
  return createElement(doc, {
    type: 'color_swatch',
    x: Math.round(position.x),
    y: Math.round(position.y),
    width: size.width,
    height: size.height,
    data: { colors: colors.slice(0, SWATCH_MAX), sourceAssetId },
  });
};

export const setSwatchColors = (
  doc: Y.Doc,
  element: CanvasElement,
  colors: readonly string[],
): void => {
  const kept = colors.slice(0, SWATCH_MAX);
  if (kept.length === 0) return;
  const layout = swatchLayout(kept.length);
  doc.transact(() => {
    setElementData(doc, element.id, { colors: kept });
    updateElement(doc, element.id, {
      width: Math.round((element.height * layout.width) / layout.height),
    });
  });
};

const toHex = (channel: number): string =>
  Math.round(Math.min(255, Math.max(0, channel)))
    .toString(16)
    .padStart(2, '0');

type Lab = [number, number, number];

const srgbToLinear = (channel: number): number => {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

const linearToSrgb = (channel: number): number => {
  const c = channel <= 0.0031308 ? 12.92 * channel : 1.055 * channel ** (1 / 2.4) - 0.055;
  return c * 255;
};

// OKLab, where a distance is close to the difference an eye sees.
const toLab = (r: number, g: number, b: number): Lab => {
  const [lr, lg, lb] = [srgbToLinear(r), srgbToLinear(g), srgbToLinear(b)];
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
};

const toRgbHex = ([L, a, b]: Lab): string => {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const r = linearToSrgb(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s);
  const g = linearToSrgb(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s);
  const blue = linearToSrgb(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s);
  return `#${toHex(r)}${toHex(g)}${toHex(blue)}`;
};

const squaredDistance = (p: Lab, q: Lab): number =>
  (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;

const MIN_OPAQUE_ALPHA = 128;

const SAME_COLOR_DISTANCE = 1e-4;

export const extractPalette = (pixels: Uint8ClampedArray, count = EXTRACTED_COUNT): string[] => {
  const points: Lab[] = [];
  for (let index = 0; index + 3 < pixels.length; index += 4) {
    if ((pixels[index + 3] ?? 0) < MIN_OPAQUE_ALPHA) continue;
    points.push(toLab(pixels[index] ?? 0, pixels[index + 1] ?? 0, pixels[index + 2] ?? 0));
  }
  if (points.length === 0) return [];

  const buckets = new Map<string, { sum: Lab; count: number }>();
  for (const point of points) {
    const key = point.map((value) => Math.round(value * 20)).join(',');
    const bucket = buckets.get(key) ?? { sum: [0, 0, 0], count: 0 };
    bucket.sum = [bucket.sum[0] + point[0], bucket.sum[1] + point[1], bucket.sum[2] + point[2]];
    bucket.count += 1;
    buckets.set(key, bucket);
  }
  const busiest = [...buckets.values()].sort((x, y) => y.count - x.count)[0];
  if (busiest === undefined) return [];
  const centres: Lab[] = [
    [
      busiest.sum[0] / busiest.count,
      busiest.sum[1] / busiest.count,
      busiest.sum[2] / busiest.count,
    ],
  ];
  while (centres.length < Math.min(count, buckets.size)) {
    let furthest: Lab | null = null;
    let furthestDistance = -1;
    for (const point of points) {
      const nearestDistance = Math.min(...centres.map((centre) => squaredDistance(point, centre)));
      if (nearestDistance > furthestDistance) {
        furthestDistance = nearestDistance;
        furthest = point;
      }
    }
    if (furthest === null || furthestDistance < SAME_COLOR_DISTANCE) break;
    centres.push(furthest);
  }

  let clusters = centres.map((centre) => ({ centre, sum: [0, 0, 0] as Lab, size: 0 }));
  for (let round = 0; round < 12; round += 1) {
    clusters = clusters.map(({ centre }) => ({ centre, sum: [0, 0, 0] as Lab, size: 0 }));
    for (const point of points) {
      const nearest = clusters.reduce((best, cluster) =>
        squaredDistance(point, cluster.centre) < squaredDistance(point, best.centre)
          ? cluster
          : best,
      );
      nearest.sum = [
        nearest.sum[0] + point[0],
        nearest.sum[1] + point[1],
        nearest.sum[2] + point[2],
      ];
      nearest.size += 1;
    }
    for (const cluster of clusters) {
      if (cluster.size > 0) {
        cluster.centre = [
          cluster.sum[0] / cluster.size,
          cluster.sum[1] / cluster.size,
          cluster.sum[2] / cluster.size,
        ];
      }
    }
  }

  return clusters
    .map((cluster) => ({ hex: toRgbHex(cluster.centre), size: cluster.size }))
    .filter((entry) => entry.size > 0)
    .sort((x, y) => y.size - x.size)
    .map((entry) => entry.hex)
    .filter((hex, index, all) => all.indexOf(hex) === index);
};

const MAX_DRAW_SIDE = 512;

const SAMPLE_COUNT = 4096;

// Sampled here because a browser that shrinks a picture blends edges into colours it lacks.
export const samplePixels = (
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  step: number,
): Uint8ClampedArray => {
  const samples: number[] = [];
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const offset = (y * width + x) * 4;
      samples.push(
        pixels[offset] ?? 0,
        pixels[offset + 1] ?? 0,
        pixels[offset + 2] ?? 0,
        pixels[offset + 3] ?? 0,
      );
    }
  }
  return new Uint8ClampedArray(samples);
};

// The address must be same-origin, or the canvas cannot be read back.
export const paletteOf = (address: string): Promise<string[]> =>
  new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const scale = Math.min(1, MAX_DRAW_SIDE / Math.max(image.naturalWidth, image.naturalHeight));
      const width = Math.max(1, Math.round(image.naturalWidth * scale));
      const height = Math.max(1, Math.round(image.naturalHeight * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (context === null) {
        reject(new Error('no canvas to read the picture on'));
        return;
      }
      context.drawImage(image, 0, 0, width, height);
      const step = Math.max(1, Math.floor(Math.sqrt((width * height) / SAMPLE_COUNT)));
      const pixels = context.getImageData(0, 0, width, height).data;
      resolve(extractPalette(samplePixels(pixels, width, height, step)));
    };
    image.onerror = () => reject(new Error('the picture did not load'));
    image.src = address;
  });
