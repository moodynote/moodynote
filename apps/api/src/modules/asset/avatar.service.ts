import { MAX_IMAGE_BYTES } from '@moodynote/shared-types';
import { Injectable } from '@nestjs/common';
import type { Readable } from 'node:stream';
import sharp from 'sharp';
import { UploadTooLargeError, UploadTypeNotAllowedError } from '../../common/errors/app-error';
import { StorageService } from '../../storage/storage.service';
import { sniffImageType } from './image-type';

const AVATAR_SIZE = 256;

const AVATAR_QUALITY = 82;

export const avatarStorageKey = (userId: string): string => `avatars/${userId}`;

@Injectable()
export class AvatarService {
  constructor(private readonly storage: StorageService) {}

  async store(userId: string, bytes: Buffer): Promise<void> {
    if (bytes.byteLength > MAX_IMAGE_BYTES) {
      throw new UploadTooLargeError(bytes.byteLength, MAX_IMAGE_BYTES);
    }
    // sharp is only given bytes that sniff as a known image type.
    if (sniffImageType(bytes) === null) throw new UploadTypeNotAllowedError();

    // sharp's rotate() with no angle applies the EXIF orientation.
    const rendered = await sharp(bytes)
      .rotate()
      .resize(AVATAR_SIZE, AVATAR_SIZE, { fit: 'cover' })
      .webp({ quality: AVATAR_QUALITY })
      .toBuffer();

    await this.storage.put(avatarStorageKey(userId), rendered, 'image/webp');
  }

  async remove(userId: string): Promise<void> {
    await this.storage.delete(avatarStorageKey(userId));
  }

  async content(userId: string): Promise<Readable> {
    return this.storage.getStream(avatarStorageKey(userId));
  }
}
