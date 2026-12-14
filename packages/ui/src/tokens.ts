export const NOTE_PALETTE = [
  { name: 'white', hex: '#ffffff' },
  { name: 'yellow', hex: '#f6dd86' },
  { name: 'orange', hex: '#f5caa2' },
  { name: 'red', hex: '#f3bab3' },
  { name: 'purple', hex: '#d6ccf2' },
  { name: 'blue', hex: '#b6d5ef' },
  { name: 'green', hex: '#c0e2c6' },
  { name: 'grey', hex: '#e3e3e1' },
] as const;

export type NoteColorName = (typeof NOTE_PALETTE)[number]['name'];

export const DEFAULT_NOTE_COLOR: string = NOTE_PALETTE[0].hex;

const PREVIOUS_NOTE_PALETTE: Record<NoteColorName, string> = {
  white: '#fcfaf6',
  yellow: '#f8e186',
  orange: '#f8c695',
  red: '#fab5aa',
  purple: '#d3c2f5',
  blue: '#a6d7f7',
  green: '#afecb7',
  grey: '#e5e3dd',
};

const CURRENT_HEX_BY_PREVIOUS_HEX = new Map<string, string>(
  NOTE_PALETTE.map((entry) => [PREVIOUS_NOTE_PALETTE[entry.name], entry.hex]),
);

export const paperColor = (hex: string): string =>
  CURRENT_HEX_BY_PREVIOUS_HEX.get(hex.toLowerCase()) ?? hex;

export const INK_PALETTE = [
  { name: 'ink', hex: '#33312c' },
  { name: 'red', hex: '#c8402f' },
  { name: 'orange', hex: '#b3701a' },
  { name: 'green', hex: '#3d8a44' },
  { name: 'blue', hex: '#2c6bc4' },
  { name: 'purple', hex: '#7549c9' },
  { name: 'pink', hex: '#c14189' },
  { name: 'paper', hex: '#fcfaf6' },
] as const;

export const DEFAULT_INK_COLOR: string = INK_PALETTE[0].hex;
export const DEFAULT_HIGHLIGHTER_COLOR: string = NOTE_PALETTE[1].hex;

export const paperBackground = (hex: string): string =>
  `color-mix(in oklab, ${paperColor(hex)} var(--paper-mix, 100%), var(--color-surface))`;

export const inkColor = (hex: string): string =>
  `oklch(from ${hex} min(calc(l * var(--ink-scale, 1) + var(--ink-lift, 0)), var(--ink-ceiling, 1)) c h)`;

export const laserColor = (hex: string): string =>
  `oklch(from ${hex} calc(0.6 + l * 0.2) max(calc(c * 1.6), 0.2) h)`;

/** Lightness capped at 0.55 so white text on it keeps a 4.5:1 contrast in both themes. */
export const inkLabelBackground = (hex: string): string =>
  `oklch(from ${inkColor(hex)} min(l, 0.55) c h)`;

/** The default light accent as a stored value, since a CSS variable means nothing in a document. */
export const STORED_ACCENT_COLOR = '#0e6a62';

/** Between -1 and 1, and the same on every device that asks for the same id. */
export const steadyFraction = (id: string): number => {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) {
    hash = (hash * 31 + id.charCodeAt(index)) | 0;
  }

  return ((Math.abs(hash) % 201) / 200) * 2 - 1;
};

export const paperTilt = (id: string, maxDegrees = 0.6): number =>
  Math.round(steadyFraction(id) * maxDegrees * 100) / 100;

/** Durations and delays in milliseconds, turns in degrees, drops in pixels. */
export const MOTION = {
  cardIn: {
    duration: 460,
    easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
    scale: 0.55,
    turn: -5,
    fade: 160,
  },
  cardOut: {
    duration: 240,
    easing: 'cubic-bezier(0.5, 0, 0.75, 0)',
    scale: 0.7,
    turn: 6,
    drop: 10,
  },
  cardStagger: 40,
  cardCrowdThreshold: 10,
  fade: { duration: 200, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
  view: { duration: 400, bezier: [0.65, 0, 0.35, 1] },
} as const;
