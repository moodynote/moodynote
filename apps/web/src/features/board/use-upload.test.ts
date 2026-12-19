import { MAX_FILE_BYTES, MAX_IMAGE_BYTES, MAX_VIDEO_BYTES } from '@moodynote/shared-types';
import type { TFunction } from 'i18next';
import { describe, expect, it } from 'vitest';
import { ApiRequestError } from '../../lib/api-client';
import {
  IMAGE_ACCEPT,
  isUploadableImage,
  uploadFailure,
  uploadLimitBytes,
  uploadRefusal,
} from './use-upload';

const file = (name: string, type: string, bytes = 16): File =>
  new File([new ArrayBuffer(bytes)], name, { type });

describe('isUploadableImage', () => {
  it('takes a file whose declared type is an accepted image', () => {
    expect(isUploadableImage(file('shot.png', 'image/png'), MAX_IMAGE_BYTES)).toBe(true);
  });

  it('takes an image the browser could not name', () => {
    expect(isUploadableImage(file('loop.gif', ''), MAX_IMAGE_BYTES)).toBe(true);
    expect(isUploadableImage(file('loop.gif', 'application/octet-stream'), MAX_IMAGE_BYTES)).toBe(
      true,
    );
  });

  it('does not care how the extension is spelled', () => {
    expect(isUploadableImage(file('LOOP.GIF', ''), MAX_IMAGE_BYTES)).toBe(true);
    expect(isUploadableImage(file('photo.JPEG', ''), MAX_IMAGE_BYTES)).toBe(true);
  });

  it('takes an image whose name says nothing, when its type does', () => {
    expect(isUploadableImage(file('clipboard', 'image/png'), MAX_IMAGE_BYTES)).toBe(true);
  });

  it('leaves anything that is neither', () => {
    expect(isUploadableImage(file('notes.txt', 'text/plain'), MAX_IMAGE_BYTES)).toBe(false);
    expect(isUploadableImage(file('drawing.svg', 'image/svg+xml'), MAX_IMAGE_BYTES)).toBe(false);
  });

  it('leaves an empty file, which is not a zero-byte image', () => {
    expect(isUploadableImage(file('shot.png', 'image/png', 0), MAX_IMAGE_BYTES)).toBe(false);
  });

  it('leaves a file over the instance limit', () => {
    expect(
      isUploadableImage(file('huge.gif', 'image/gif', MAX_IMAGE_BYTES + 1), MAX_IMAGE_BYTES),
    ).toBe(false);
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

const MEGABYTE = 1024 * 1024;

describe('uploadRefusal', () => {
  it('lets a file go up to its limit, and names the limit over it', () => {
    const limit = 5 * MEGABYTE;
    expect(uploadRefusal(file('shot.png', 'image/png', limit), limit, t)).toBeNull();
    expect(uploadRefusal(file('shot.png', 'image/png', limit + 1), limit, t)).toBe(
      'upload.tooLarge 5 MB',
    );
  });

  it('says a file is empty', () => {
    expect(uploadRefusal(file('brief.txt', 'text/plain', 0), MEGABYTE, t)).toBe('upload.empty');
  });
});

describe('uploadLimitBytes', () => {
  it('holds only an image to the limit of the instance', () => {
    expect(uploadLimitBytes('image', MEGABYTE)).toBe(MEGABYTE);
    expect(uploadLimitBytes('file', MEGABYTE)).toBe(MAX_FILE_BYTES);
    expect(uploadLimitBytes('video', MEGABYTE)).toBe(MAX_VIDEO_BYTES);
  });
});

describe('uploadFailure', () => {
  it('gives the reason of the server when there is one', () => {
    const refused = new ApiRequestError(415, { code: 'UPLOAD_TYPE_NOT_ALLOWED', message: '' });
    const translate = ((key: string) => `text of ${key}`) as TFunction;
    expect(uploadFailure(refused, translate)).toBe('text of error.UPLOAD_TYPE_NOT_ALLOWED');
  });

  it('names the limit the server refused the file for', () => {
    const refused = new ApiRequestError(413, {
      code: 'UPLOAD_TOO_LARGE',
      message: '',
      details: { limitBytes: 2 * MEGABYTE },
    });
    expect(uploadFailure(refused, t)).toBe('upload.tooLarge 2 MB');
  });

  it('says only that it failed when the request never got an answer', () => {
    expect(uploadFailure(new TypeError('Failed to fetch'), t)).toBe('upload.failed');
  });
});
