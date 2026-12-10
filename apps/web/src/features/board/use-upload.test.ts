import { MAX_IMAGE_BYTES } from '@moodynote/shared-types';
import { describe, expect, it } from 'vitest';
import { IMAGE_ACCEPT, isUploadableImage } from './use-upload';

const file = (name: string, type: string, bytes = 16): File =>
  new File([new ArrayBuffer(bytes)], name, { type });

describe('isUploadableImage', () => {
  it('takes a file whose declared type is an accepted image', () => {
    expect(isUploadableImage(file('shot.png', 'image/png'))).toBe(true);
  });

  it('takes an image the browser could not name', () => {
    expect(isUploadableImage(file('loop.gif', ''))).toBe(true);
    expect(isUploadableImage(file('loop.gif', 'application/octet-stream'))).toBe(true);
  });

  it('does not care how the extension is spelled', () => {
    expect(isUploadableImage(file('LOOP.GIF', ''))).toBe(true);
    expect(isUploadableImage(file('photo.JPEG', ''))).toBe(true);
  });

  it('takes an image whose name says nothing, when its type does', () => {
    expect(isUploadableImage(file('clipboard', 'image/png'))).toBe(true);
  });

  it('leaves anything that is neither', () => {
    expect(isUploadableImage(file('notes.txt', 'text/plain'))).toBe(false);
    expect(isUploadableImage(file('drawing.svg', 'image/svg+xml'))).toBe(false);
  });

  it('leaves an empty file, which is not a zero-byte image', () => {
    expect(isUploadableImage(file('shot.png', 'image/png', 0))).toBe(false);
  });

  it('leaves a file over the instance limit', () => {
    expect(isUploadableImage(file('huge.gif', 'image/gif', MAX_IMAGE_BYTES + 1))).toBe(false);
  });
});

describe('IMAGE_ACCEPT', () => {
  it('offers the picker both ways of naming a format', () => {
    expect(IMAGE_ACCEPT).toContain('image/gif');
    expect(IMAGE_ACCEPT).toContain('.gif');
  });
});
