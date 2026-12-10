import {
  createBoardDoc,
  createElement,
  snapshotElements,
  type Clipping,
} from '@moodynote/board-doc';
import type { BoardId } from '@moodynote/shared-types';
import { describe, expect, it } from 'vitest';
import { heldClipping, holdClipping } from './clipboard';

const BOARD = '11111111-1111-4111-8111-111111111111' as BoardId;

const fakeClipboard = (): DataTransfer => {
  const valuesByType = new Map<string, string>();
  return {
    setData: (type: string, value: string) => {
      valuesByType.set(type, value);
    },
    getData: (type: string) => valuesByType.get(type) ?? '',
  } as unknown as DataTransfer;
};

const copyOf = (text: string): Clipping => {
  const doc = createBoardDoc(BOARD);
  const id = createElement(doc, {
    type: 'note',
    x: 0,
    y: 0,
    width: 240,
    height: 120,
    data: { color: '#ffffff', variant: 'flat' } as never,
    text,
  });

  const clipping = snapshotElements(doc, [id]);
  if (clipping === null) throw new Error('the note could not be copied');
  return clipping;
};

describe('the canvas clipboard', () => {
  it('gives back what was copied, while the clipboard still carries its mark', () => {
    const clipping = copyOf('Palette reference');
    const clipboard = fakeClipboard();
    holdClipping(clipboard, clipping);

    expect(heldClipping(clipboard)).toBe(clipping);
  });

  it('gives back nothing once something else has been copied', () => {
    const clipboard = fakeClipboard();
    holdClipping(clipboard, copyOf('Palette reference'));

    const afterwards = fakeClipboard();
    afterwards.setData('text/plain', 'https://example.com/art');

    expect(heldClipping(afterwards)).toBeNull();
  });

  it('gives back nothing for a copy that a later one replaced', () => {
    const first = fakeClipboard();
    holdClipping(first, copyOf('First'));
    holdClipping(fakeClipboard(), copyOf('Second'));

    expect(heldClipping(first)).toBeNull();
  });

  it('puts the text of what was copied where another application will find it', () => {
    const clipboard = fakeClipboard();
    holdClipping(clipboard, copyOf('Palette reference'));

    expect(clipboard.getData('text/plain')).toBe('Palette reference');
  });

  it('escapes the text it marks, so a note about markup stays one element', () => {
    const clipboard = fakeClipboard();
    holdClipping(clipboard, copyOf('<div> & <span>'));

    expect(clipboard.getData('text/html')).toContain('&lt;div&gt; &amp; &lt;span&gt;');
    expect(heldClipping(clipboard)).not.toBeNull();
  });

  it('reads nothing from a clipboard that is not there at all', () => {
    holdClipping(fakeClipboard(), copyOf('Palette reference'));

    expect(heldClipping(null)).toBeNull();
  });
});
