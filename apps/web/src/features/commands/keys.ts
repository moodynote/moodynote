export type Keys = readonly string[];

export const KEYS = {
  palette: ['mod', 'K'],
  keys: ['?'],
  addNote: ['N'],
  addFrame: ['F'],
  undo: ['mod', 'Z'],
  redo: ['mod', 'shift', 'Z'],
  selectAll: ['mod', 'A'],
  duplicate: ['mod', 'D'],
  copy: ['mod', 'C'],
  paste: ['mod', 'V'],
  delete: ['Delete'],
  deselect: ['Esc'],
  zoomIn: ['mod', '+'],
  zoomOut: ['mod', '−'],
  zoomReset: ['mod', '0'],
  zoomFit: ['shift', '1'],
  pan: ['Space', 'drag'],
  noteRight: ['Tab'],
  noteToward: ['mod', 'arrow'],
} as const satisfies Record<string, Keys>;

export const isApple = (): boolean => /Mac|iPhone|iPad|iPod/.test(navigator.userAgent);

const APPLE_CAPS: Readonly<Record<string, string>> = {
  mod: '⌘',
  shift: '⇧',
  alt: '⌥',
  arrow: '←↑↓→',
};
const OTHER_CAPS: Readonly<Record<string, string>> = {
  mod: 'Ctrl',
  shift: 'Shift',
  alt: 'Alt',
  arrow: '←↑↓→',
};

export const keyCaps = (keys: Keys, isAppleDevice: boolean): string[] =>
  keys.map((key) => (isAppleDevice ? APPLE_CAPS : OTHER_CAPS)[key] ?? key);

export const keysText = (keys: Keys, isAppleDevice: boolean): string =>
  keyCaps(keys, isAppleDevice).join(isAppleDevice ? '' : '+');
