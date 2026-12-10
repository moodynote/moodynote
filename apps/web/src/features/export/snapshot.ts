import { IMAGE_VARIANT_WIDTHS, variantWidthFor } from '@moodynote/shared-types';
import { refreshSession } from '../auth/refresh';
import type { Rect } from '../board/canvas/geometry';
import type { PdfPage } from './pdf';
import { pixelRatio } from './region';

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const XHTML_NAMESPACE = 'http://www.w3.org/1999/xhtml';

const INHERITED_PROPERTIES = [
  'direction',
  'font-family',
  'font-feature-settings',
  'font-kerning',
  'font-size',
  'font-style',
  'font-variation-settings',
  'font-weight',
  'letter-spacing',
  'line-height',
  'text-rendering',
  'word-spacing',
  '-webkit-font-smoothing',
  '-moz-osx-font-smoothing',
];

const STILL_PICTURE_CSS = `
*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; }
[data-element-id] { outline: none !important; }
[data-element-id].shadow-selected, [data-element-id].shadow-floating { box-shadow: var(--shadow-resting) !important; }
`;

const withTimeout = <T>(timeoutMs: number, promise: Promise<T>, fallback: T): Promise<T> =>
  Promise.race([
    promise,
    new Promise<T>((resolve) => window.setTimeout(() => resolve(fallback), timeoutMs)),
  ]);

const rasteriseSvg = async (
  svg: string,
  width: number,
  height: number,
  hasWhiteGround = true,
): Promise<HTMLCanvasElement> => {
  const svgImage = new Image();
  await new Promise<void>((resolve, reject) => {
    svgImage.onload = () => resolve();
    svgImage.onerror = () => reject(new Error('The board could not be drawn.'));
    // Chromium taints a canvas that drew HTML from a blob URL, not from a data URL.
    svgImage.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });
  // WebKit can leave decode() of a loaded SVG image unsettled.
  await withTimeout(
    2000,
    svgImage.decode().catch(() => undefined),
    undefined,
  );

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (context === null) throw new Error('No canvas to draw the board on.');

  // WebKit draws the pictures inside an SVG image before they are decoded: redraw until two agree.
  let lastRows: Uint8ClampedArray[] | null = null;
  for (let round = 0; round < STEADY_ROUNDS; round += 1) {
    context.clearRect(0, 0, width, height);
    if (hasWhiteGround) {
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, width, height);
    }
    context.drawImage(svgImage, 0, 0, width, height);
    const rows = Array.from(
      { length: Math.min(SAMPLED_ROWS, height) },
      (_, row) =>
        context.getImageData(0, Math.floor(((row + 0.5) * height) / SAMPLED_ROWS), width, 1).data,
    );
    if (lastRows !== null && rows.every((line, row) => sameBytes(line, lastRows?.[row]))) break;
    lastRows = rows;
    await new Promise((resolve) => window.setTimeout(resolve, STEADY_WAIT_MS));
  }
  return canvas;
};

const STEADY_ROUNDS = 10;
const STEADY_WAIT_MS = 150;
const SAMPLED_ROWS = 24;

const sameBytes = (a: Uint8ClampedArray, b: Uint8ClampedArray | undefined): boolean => {
  if (a.length !== b?.length) return false;
  for (let index = 0; index < a.length; index += 1) if (a[index] !== b[index]) return false;
  return true;
};

let exportSupport: Promise<boolean> | null = null;

const SUPPORT_PROBE_TIMEOUT_MS = 4000;

// Safari taints a canvas that drew an SVG foreignObject, so support is probed once by drawing.
export const canExport = (): Promise<boolean> => {
  const probeSupport = async () => {
    try {
      const canvas = await rasteriseSvg(
        `<svg xmlns="${SVG_NAMESPACE}" width="2" height="2"><foreignObject width="2" height="2"><div xmlns="${XHTML_NAMESPACE}" style="width:2px;height:2px;background:#ff0000"></div></foreignObject></svg>`,
        2,
        2,
      );
      const red = canvas.getContext('2d')?.getImageData(0, 0, 1, 1).data[0] ?? 0;
      return red > 200;
    } catch {
      return false;
    }
  };
  exportSupport ??= withTimeout(SUPPORT_PROBE_TIMEOUT_MS, probeSupport(), false);
  return exportSupport;
};

const readStyleSheets = (): string => {
  let css = '';
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      for (const rule of Array.from(sheet.cssRules)) css += `${rule.cssText}\n`;
    } catch {
      // A cross-origin sheet cannot be read.
    }
  }
  return css;
};

// An SVG drawn as an image loads nothing external, so every picture is inlined as a data URL.
const blobToDataUrl = (blob: Blob): Promise<string | null> =>
  new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });

export type PictureCache = Map<string, Promise<string | null>>;

const fetchAsDataUrl = (url: string, cache: PictureCache): Promise<string | null> => {
  let cached = cache.get(url);
  if (cached === undefined) {
    cached = (async () => {
      try {
        let response = await fetch(url);
        if (response.status === 401 && (await refreshSession()) !== null) {
          response = await fetch(url);
        }
        return response.ok ? await blobToDataUrl(await response.blob()) : null;
      } catch {
        return null;
      }
    })();
    cache.set(url, cached);
  }
  return cached;
};

const exportRenditionUrl = (
  source: string,
  devicePixels: number,
  mayUseOriginal: boolean,
): string => {
  const url = new URL(source, window.location.href);
  url.searchParams.delete('retry');
  const shownWidth = url.searchParams.get('w');
  if (!url.pathname.startsWith('/api/assets/') || shownWidth === null) return url.href;

  const wantedWidth = variantWidthFor(devicePixels);
  if (wantedWidth === null && mayUseOriginal) url.searchParams.delete('w');
  else {
    const width = wantedWidth ?? Math.max(...IMAGE_VARIANT_WIDTHS);
    if (width > Number(shownWidth)) url.searchParams.set('w', String(width));
  }
  return url.href;
};

const prepareCopy = (
  live: HTMLElement,
  copy: HTMLElement,
  scale: number,
  ratio: number,
  cache: PictureCache,
): Promise<unknown>[] => {
  const mayUseOriginal = live.dataset.elementType === 'image';
  const liveImages = live.querySelectorAll('img');
  const pictures = Array.from(copy.querySelectorAll('img'), (image, index) => {
    const original = liveImages[index];
    const source =
      original === undefined ? '' : original.currentSrc === '' ? original.src : original.currentSrc;
    image.removeAttribute('srcset');
    image.removeAttribute('loading');
    if (source === '' || original === undefined) {
      image.remove();
      return Promise.resolve();
    }
    const width = (original.getBoundingClientRect().width / scale) * ratio;
    return fetchAsDataUrl(exportRenditionUrl(source, width, mayUseOriginal), cache).then(
      (dataUrl) => {
        if (dataUrl === null) image.remove();
        else image.src = dataUrl;
      },
    );
  });

  const liveFields = live.querySelectorAll('input, textarea');
  copy.querySelectorAll('input, textarea').forEach((field, index) => {
    const value = (liveFields[index] as HTMLInputElement | HTMLTextAreaElement | undefined)?.value;
    if (value === undefined) return;
    if (field instanceof HTMLTextAreaElement) field.textContent = value;
    else field.setAttribute('value', value);
  });

  copy.querySelectorAll('iframe, video, [data-export-skip]').forEach((node) => node.remove());
  return pictures;
};

const escapeAttribute = (value: string): string =>
  value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;');

export type BoardPicture = {
  canvas: HTMLCanvasElement;
  region: Rect;
};

export type BoardCopy = {
  region: Rect;
  ratio: number;
  frame: HTMLDivElement;
  rootDataAttributes: Map<string, string>;
  rootFontSize: string;
  ready: Promise<unknown>;
};

// Reads the page synchronously, so a board leaving the screen can still be copied; pictures follow.
export const copyBoard = ({
  world,
  scale,
  region,
  includedIds = null,
  ratio = pixelRatio(region),
  cache = new Map(),
}: {
  world: HTMLElement;
  scale: number;
  region: Rect;
  includedIds?: ReadonlySet<string> | null;
  ratio?: number;
  cache?: PictureCache;
}): BoardCopy => {
  const copy = world.cloneNode(false) as HTMLElement;
  copy.style.transform = `translate(${String(-region.x)}px, ${String(-region.y)}px)`;

  const pictures: Promise<unknown>[] = [];
  for (const child of Array.from(world.children)) {
    if (!(child instanceof HTMLElement)) continue;
    const id = child.dataset.elementId ?? child.dataset.elementTags;
    if (id === undefined || (includedIds !== null && !includedIds.has(id))) continue;
    const twin = child.cloneNode(true) as HTMLElement;
    pictures.push(...prepareCopy(child, twin, scale, ratio, cache));
    copy.append(twin);
  }

  const frame = document.createElementNS(XHTML_NAMESPACE, 'div') as HTMLDivElement;
  const worldStyle = getComputedStyle(world);
  for (const name of INHERITED_PROPERTIES) {
    const value = worldStyle.getPropertyValue(name);
    if (value !== '') frame.style.setProperty(name, value);
  }
  frame.style.color = 'var(--color-foreground)';
  frame.style.position = 'relative';
  frame.style.overflow = 'hidden';
  frame.style.width = `${String(region.width)}px`;
  frame.style.height = `${String(region.height)}px`;
  frame.append(copy);

  return {
    region,
    ratio,
    frame,
    rootDataAttributes: new Map(
      Array.from(document.documentElement.attributes)
        .filter(({ name }) => name.startsWith('data-'))
        .map(({ name, value }) => [name, value]),
    ),
    rootFontSize: getComputedStyle(document.documentElement).fontSize,
    ready: Promise.all(pictures),
  };
};

export type Look = { theme?: 'light' | 'dark'; palette?: string; ground?: boolean };

export const drawCopy = async (copy: BoardCopy, look: Look = {}): Promise<BoardPicture> => {
  await copy.ready;
  const { region, ratio, frame } = copy;
  const hasGround = look.ground ?? true;
  frame.style.background = hasGround ? 'var(--color-canvas)' : 'transparent';

  const attributes = new Map(copy.rootDataAttributes);
  if (look.theme !== undefined) attributes.set('data-theme', look.theme);
  if (look.palette !== undefined) attributes.set('data-palette', look.palette);
  const rootAttributes = Array.from(
    attributes,
    ([name, value]) => ` ${name}="${escapeAttribute(value)}"`,
  ).join('');
  const css = `${readStyleSheets()}${STILL_PICTURE_CSS}`.replaceAll(']]>', ']]]]><![CDATA[>');
  const width = Math.max(1, Math.round(region.width * ratio));
  const height = Math.max(1, Math.round(region.height * ratio));
  // WebKit ignores the SVG viewBox for HTML inside a foreignObject, so the frame scales itself.
  frame.style.transformOrigin = '0 0';
  frame.style.transform = `scale(${String(width / region.width)}, ${String(height / region.height)})`;
  const svg =
    `<svg xmlns="${SVG_NAMESPACE}" width="${String(width)}" height="${String(height)}" style="font-size:${copy.rootFontSize}"${rootAttributes}>` +
    `<style><![CDATA[${css}]]></style>` +
    `<foreignObject x="0" y="0" width="${String(width)}" height="${String(height)}">${new XMLSerializer().serializeToString(frame)}</foreignObject></svg>`;

  return { canvas: await rasteriseSvg(svg, width, height, hasGround), region };
};

export const drawBoard = (options: Parameters<typeof copyBoard>[0]): Promise<BoardPicture> =>
  drawCopy(copyBoard(options));

export const blobOf = (canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> =>
  new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) =>
        blob === null ? reject(new Error('The picture could not be saved.')) : resolve(blob),
      type,
      quality,
    );
  });

export const pngOf = (picture: BoardPicture): Promise<Blob> => blobOf(picture.canvas, 'image/png');

export const pdfPageOf = async (picture: BoardPicture): Promise<PdfPage> => ({
  jpeg: new Uint8Array(await (await blobOf(picture.canvas, 'image/jpeg', 0.92)).arrayBuffer()),
  pixelSize: { width: picture.canvas.width, height: picture.canvas.height },
  boardSize: { width: picture.region.width, height: picture.region.height },
});
