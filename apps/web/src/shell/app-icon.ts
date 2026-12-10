// Newsreader's capital M in font units, with y pointing down.
const LETTER_M_PATH =
  'M1947 -83L2121 -33L2121 0L1424 0L1424 -33L1603 -75L1510 -1305L1526 -1303L1011 12L856 12L326 -1285L343 -1288L267 -72L449 -33L449 0L26 0L26 -33L193 -72L271 -1322L89 -1397L89 -1430L629 -1430L1087 -297L1055 -297L1496 -1430L2034 -1430L2034 -1397L1844 -1350L1947 -83Z';
const LETTER_M_BOUNDS = { left: 26, top: -1430, right: 2121, bottom: 12 };

const TILE_NOTE_PATH =
  'M172 136H340A36 36 0 0 1 376 172V306L306 376H172A36 36 0 0 1 136 340V172A36 36 0 0 1 172 136Z';
const TILE_FOLD_PATH = 'M376 306L306 376V322A16 16 0 0 1 322 306Z';
const TAB_NOTE_PATH =
  'M60 12H452A48 48 0 0 1 500 60V372L372 500H60A48 48 0 0 1 12 452V60A48 48 0 0 1 60 12Z';
const TAB_FOLD_PATH = 'M500 372L372 500V404A32 32 0 0 1 404 372Z';

const WALL_DOTS_PATH = Array.from({ length: 64 }, (_, index) => {
  const x = 32 + (index % 8) * 64;
  const y = 32 + Math.floor(index / 8) * 64;
  return `M${String(x - 6)} ${String(y)}a6 6 0 1 0 12 0a6 6 0 1 0 -12 0`;
}).join('');

const roundToThousandths = (value: number): string => String(Math.round(value * 1000) / 1000);

/** Centred on (x, y). An outline thickens the hairlines so they survive at 16 pixels. */
const drawLetterM = (
  fill: string,
  width: number,
  x: number,
  y: number,
  outlineWidth = 0,
): string => {
  const scale = width / (LETTER_M_BOUNDS.right - LETTER_M_BOUNDS.left);
  const left = x - ((LETTER_M_BOUNDS.left + LETTER_M_BOUNDS.right) / 2) * scale;
  const top = y - ((LETTER_M_BOUNDS.top + LETTER_M_BOUNDS.bottom) / 2) * scale;
  const strokeAttributes =
    outlineWidth > 0
      ? ` stroke="${fill}" stroke-width="${String(outlineWidth)}" stroke-linejoin="round"`
      : '';
  return `<path d="${LETTER_M_PATH}" fill="${fill}"${strokeAttributes} transform="translate(${roundToThousandths(left)} ${roundToThousandths(top)}) scale(${roundToThousandths(scale)})"/>`;
};

const wrapInSvg = (body: string): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${body}</svg>`;

export type NoteColors = { surface: string; border: string; ink: string; accent: string };

/** The shadow colour carries its own opacity. */
export type WallColors = NoteColors & { canvas: string; canvasDot: string; shadow: string };

export const tabIcon = (colors: NoteColors): string =>
  wrapInSvg(
    `<path d="${TAB_NOTE_PATH}" fill="${colors.surface}" stroke="${colors.border}" stroke-width="16"/>` +
      `<path d="${TAB_FOLD_PATH}" fill="${colors.accent}"/>` +
      drawLetterM(colors.ink, 300, 240, 248, 120),
  );

export const tileIcon = (colors: WallColors): string =>
  wrapInSvg(
    `<rect width="512" height="512" fill="${colors.canvas}"/>` +
      `<path d="${WALL_DOTS_PATH}" fill="${colors.canvasDot}"/>` +
      `<g transform="rotate(-8 256 256)">` +
      `<path d="${TILE_NOTE_PATH}" transform="translate(0 12)" fill="${colors.shadow}"/>` +
      `<path d="${TILE_NOTE_PATH}" fill="${colors.surface}" stroke="${colors.border}" stroke-width="3"/>` +
      `<path d="${TILE_FOLD_PATH}" fill="${colors.accent}"/>` +
      drawLetterM(colors.ink, 172, 250, 250) +
      `</g>`,
  );

const TAB_ICON_SELECTOR = 'link[rel="icon"][type="image/svg+xml"]';

const currentNoteColors = (): NoteColors | null => {
  const rootStyle = getComputedStyle(document.documentElement);
  const readColorToken = (name: string): string =>
    rootStyle.getPropertyValue(`--color-${name}`).trim();
  const colors = {
    surface: readColorToken('surface'),
    border: readColorToken('border'),
    ink: readColorToken('ink'),
    accent: readColorToken('accent'),
  };
  return Object.values(colors).includes('') ? null : colors;
};

export const initAppIcon = (): void => {
  const iconLink = document.querySelector<HTMLLinkElement>(TAB_ICON_SELECTOR);
  if (iconLink === null) return;
  const redrawIcon = (): void => {
    const colors = currentNoteColors();
    if (colors === null) return;
    const href = `data:image/svg+xml,${encodeURIComponent(tabIcon(colors))}`;
    if (iconLink.href !== href) iconLink.href = href;
  };
  redrawIcon();
  new MutationObserver(redrawIcon).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme', 'data-palette'],
  });
};
