import { MAX_FILE_BYTES, MAX_IMAGE_BYTES } from '@moodynote/shared-types';
import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';
import { ApiRequestError } from '../../lib/api-client';
import { IMAGE_ACCEPT, isUploadableImage, uploadFailure, uploadRefusal } from './use-upload';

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

const t = ((key: string, values?: { limit: string }) =>
  values === undefined ? key : `${key} ${values.limit}`) as TFunction;

describe('uploadRefusal', () => {
  it('lets a file go up to the limit of its kind', () => {
    expect(uploadRefusal('image', file('shot.png', 'image/png', MAX_IMAGE_BYTES), t)).toBeNull();
    expect(uploadRefusal('file', file('shot.png', 'image/png', MAX_IMAGE_BYTES + 1), t)).toBeNull();
  });

  it('names the limit a file is over', () => {
    expect(uploadRefusal('image', file('shot.png', 'image/png', MAX_IMAGE_BYTES + 1), t)).toBe(
      'upload.tooLarge 25 MB',
    );
    expect(uploadRefusal('file', file('a.zip', 'application/zip', MAX_FILE_BYTES + 1), t)).toBe(
      'upload.tooLarge 50 MB',
    );
  });

  it('says a file is empty', () => {
    expect(uploadRefusal('file', file('brief.txt', 'text/plain', 0), t)).toBe('upload.empty');
  });
});

describe('uploadFailure', () => {
  it('gives the reason of the server when there is one', () => {
    const refused = new ApiRequestError(415, { code: 'UPLOAD_TYPE_NOT_ALLOWED', message: '' });
    const translate = ((key: string) => `text of ${key}`) as TFunction;
    expect(uploadFailure(refused, translate)).toBe('text of error.UPLOAD_TYPE_NOT_ALLOWED');
  });

  it('says only that it failed when the request never got an answer', () => {
    expect(uploadFailure(new TypeError('Failed to fetch'), t)).toBe('upload.failed');
  });
});
