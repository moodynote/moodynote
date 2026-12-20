import { MAX_IMAGE_BYTES } from '@moodynote/shared-types';
import sharp from 'sharp';
import { UploadTooLargeError, UploadTypeNotAllowedError } from '../../common/errors/app-error';
import { AvatarService, avatarStorageKey } from './avatar.service';

type StorageWrite = { key: string; body: Buffer; contentType: string };

const createRecordingStorage = (writes: StorageWrite[]) =>
  ({
    put: (key: string, body: Buffer, contentType: string) => {
      writes.push({ key, body, contentType });
      return Promise.resolve();
    },
    delete: () => Promise.resolve(),
    getStream: () => Promise.reject(new Error('not read in these tests')),
  }) as never;

const instanceWithLimit = (imageBytes: number) =>
  ({ getSettings: () => Promise.resolve({ uploadLimits: { imageBytes } }) }) as never;

const png = (width: number, height: number) =>
  sharp({
    create: { width, height, channels: 3, background: { r: 200, g: 60, b: 30 } },
  })
    .png()
    .toBuffer();

describe('AvatarService', () => {
  it('stores any accepted image as a square webp at the user key', async () => {
    const writes: StorageWrite[] = [];
    const service = new AvatarService(
      createRecordingStorage(writes),
      instanceWithLimit(MAX_IMAGE_BYTES),
    );

    await service.store('user-1', await png(300, 120));

    expect(writes).toHaveLength(1);
    expect(writes[0]!.key).toBe(avatarStorageKey('user-1'));
    expect(writes[0]!.contentType).toBe('image/webp');

    const metadata = await sharp(writes[0]!.body).metadata();
    expect(metadata.format).toBe('webp');
    expect(metadata.width).toBe(metadata.height);
  });

  it('refuses bytes that are not an accepted image', async () => {
    const service = new AvatarService(
      createRecordingStorage([]),
      instanceWithLimit(MAX_IMAGE_BYTES),
    );

    await expect(service.store('user-1', Buffer.from('<svg/>'))).rejects.toBeInstanceOf(
      UploadTypeNotAllowedError,
    );
  });

  it('refuses an upload over the instance ceiling before touching the pixels', async () => {
    const service = new AvatarService(
      createRecordingStorage([]),
      instanceWithLimit(MAX_IMAGE_BYTES),
    );

    await expect(service.store('user-1', Buffer.alloc(MAX_IMAGE_BYTES + 1))).rejects.toBeInstanceOf(
      UploadTooLargeError,
    );
  });

  it('refuses a picture over the limit of the instance', async () => {
    const picture = await png(300, 120);
    const service = new AvatarService(
      createRecordingStorage([]),
      instanceWithLimit(picture.length - 1),
    );

    await expect(service.store('user-1', picture)).rejects.toBeInstanceOf(UploadTooLargeError);
  });
});
