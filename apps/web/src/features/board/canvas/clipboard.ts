import { clippingText, type Clipping } from '@moodynote/board-doc';

// In text/html because some browsers drop a custom clipboard type.
const CLIPPING_ATTRIBUTE = 'data-moodynote-clipping';
const CLIPPING_ATTRIBUTE_PATTERN = new RegExp(`${CLIPPING_ATTRIBUTE}="([^"]+)"`);

let held: { clipping: Clipping; token: string } | null = null;
let copyCount = 0;

const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export const holdClipping = (clipboard: DataTransfer, clipping: Clipping): void => {
  held?.clipping.holder.destroy();

  // Not a secret: it only has to differ from the last copy and from another tab's.
  const token = `${(copyCount += 1)}-${Math.random().toString(36).slice(2)}`;
  held = { clipping, token };

  const text = clippingText(clipping);
  clipboard.setData('text/plain', text);
  clipboard.setData('text/html', `<div ${CLIPPING_ATTRIBUTE}="${token}">${escapeHtml(text)}</div>`);
};

export const heldClipping = (clipboard: DataTransfer | null): Clipping | null => {
  const token = CLIPPING_ATTRIBUTE_PATTERN.exec(clipboard?.getData('text/html') ?? '')?.[1] ?? null;
  return held !== null && token === held.token ? held.clipping : null;
};
