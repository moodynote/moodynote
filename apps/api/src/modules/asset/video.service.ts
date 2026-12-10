import {
  MAX_VIDEO_BYTES,
  newAssetId,
  VIDEO_JOBS_KEY,
  videoStorageKeys,
  type Asset,
  type AssetId,
  type UserId,
  type VideoJob,
  type WorkspaceId,
} from '@moodynote/shared-types';
import { Inject, Injectable } from '@nestjs/common';
import type Redis from 'ioredis';
import { createHash } from 'node:crypto';
import type { Readable } from 'node:stream';
import { AssetNotFoundError, UploadTooLargeError } from '../../common/errors/app-error';
import { REDIS } from '../../redis/redis.module';
import { StorageService, StreamRefusedError } from '../../storage/storage.service';
import { AssetRepository } from './asset.repository';
import { toAsset } from './asset.service';

@Injectable()
export class VideoService {
  constructor(
    private readonly assets: AssetRepository,
    private readonly storage: StorageService,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async upload(
    workspaceId: WorkspaceId,
    userId: UserId,
    body: AsyncIterable<unknown>,
    filename: string,
  ): Promise<Asset> {
    const id = newAssetId();
    const prefix = `assets/${workspaceId}/video-${id}`;
    const { original: originalKey } = videoStorageKeys(prefix);
    const hash = createHash('sha256');

    let sizeBytes: number;
    try {
      sizeBytes = await this.storage.putStream(
        originalKey,
        body,
        'application/octet-stream',
        MAX_VIDEO_BYTES,
        (chunk) => hash.update(chunk),
      );
    } catch (error: unknown) {
      if (error instanceof StreamRefusedError) throw new UploadTooLargeError(0, MAX_VIDEO_BYTES);
      throw error;
    }

    const sha256 = hash.digest('hex');
    const existing = await this.assets.findByHash(workspaceId, sha256);
    if (existing !== null) {
      await this.storage.delete(originalKey);
      return toAsset(existing);
    }

    const row = await this.assets.insert({
      id,
      workspaceId,
      sha256,
      // Until the worker stores the MP4, the original is served only as a download.
      mimeType: 'application/octet-stream',
      sizeBytes,
      storageKey: originalKey,
      originalFilename: filename,
      metadata: { video: { status: 'converting', durationSeconds: null } },
      createdBy: userId,
    });

    const job: VideoJob = { assetId: id, attempt: 0 };
    await this.redis.lpush(VIDEO_JOBS_KEY, JSON.stringify(job));
    return toAsset(row);
  }

  async original(id: AssetId): Promise<{ stream: Readable; filename: string | null }> {
    const row = await this.assets.findById(id);
    if (row?.metadata.video === undefined) throw new AssetNotFoundError(id);
    const prefix = row.storageKey.replace(/\.(original|mp4)$/, '');
    return {
      stream: await this.storage.getStream(videoStorageKeys(prefix).original),
      filename: row.originalFilename,
    };
  }

  async get(id: AssetId): Promise<Asset> {
    const row = await this.assets.findById(id);
    if (row === null) throw new AssetNotFoundError(id);
    return toAsset(row);
  }
}
