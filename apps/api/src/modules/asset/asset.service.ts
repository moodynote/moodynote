import {
  IMAGE_MIME_TYPES,
  MAX_FILE_BYTES,
  chooseVariant,
  newAssetId,
  type Asset,
  type AssetId,
  type AssetMimeType,
  type AssetUploadQuery,
  type FileUploadQuery,
  type AssetVariant,
  type UserId,
  type WorkspaceId,
} from '@moodynote/shared-types';
import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { Readable } from 'node:stream';
import {
  AssetNotFoundError,
  LinkUnreachableError,
  UploadTooLargeError,
  UploadTypeNotAllowedError,
} from '../../common/errors/app-error';
import { isFetchableUrl } from '../../common/outbound/address-policy';
import { readPageMetadata } from '../../common/outbound/open-graph';
import {
  fetchResource,
  type FetchedResource,
  type FetchLimits,
} from '../../common/outbound/outbound-fetch';
import type { AssetRow } from '../../database/schema';
import { StorageService } from '../../storage/storage.service';
import { imageLimitOf } from '../instance/image-limit';
import { InstanceRepository } from '../instance/instance.repository';
import { AssetRepository } from './asset.repository';
import { sniffImageType } from './image-type';
import {
  probeImage,
  renderVariants,
  variantKey,
  type ProbedImage,
  type RenderedVariant,
} from './image-variants';
import { isPdf, pageVariants, renderFirstPage } from './pdf-preview';

export type AssetContent = {
  asset: Asset;
  stream: Readable;
  contentType: string;
  sizeBytes: number;
  etag: string;
  range?: { first: number; last: number; total: number };
};

const IMAGE_LIMITS: FetchLimits = {
  maxBytes: 8 * 1024 * 1024,
  timeoutMs: 8_000,
  maxRedirects: 5,
  // A page cut short still holds its head; an incomplete image is refused once sniffed.
  onIncomplete: 'keep',
};

const IMAGE_ACCEPT = 'image/*';

@Injectable()
export class AssetService {
  private readonly logger = new Logger(AssetService.name);
  private hasWarnedNoPoppler = false;

  constructor(
    private readonly assets: AssetRepository,
    private readonly storage: StorageService,
    private readonly instance: InstanceRepository,
  ) {}

  async upload(
    workspaceId: WorkspaceId,
    userId: UserId,
    bytes: Buffer,
    query: AssetUploadQuery,
  ): Promise<Asset> {
    const imageLimitBytes = imageLimitOf(await this.instance.getSettings());
    if (bytes.length === 0 || bytes.length > imageLimitBytes) {
      throw new UploadTooLargeError(bytes.length, imageLimitBytes);
    }

    const mimeType = sniffImageType(bytes);
    if (mimeType === null) throw new UploadTypeNotAllowedError();

    const sha256 = createHash('sha256').update(bytes).digest('hex');

    const existing = await this.assets.findByHash(workspaceId, sha256);
    if (existing !== null) return toAsset(existing);

    const probed = await probeImage(bytes);
    const variants = await this.renderVariantsOrNone(bytes, probed);

    const storageKey = `assets/${workspaceId}/${sha256}`;
    await this.storage.put(storageKey, bytes, mimeType);
    for (const variant of variants) {
      await this.storage.put(variantKey(storageKey, variant.width), variant.bytes, 'image/webp');
    }

    // The row goes in last, so it never names a rendition whose object is not stored yet.
    const row = await this.assets.insert({
      id: newAssetId(),
      workspaceId,
      sha256,
      mimeType,
      sizeBytes: bytes.length,
      storageKey,
      originalFilename: query.filename ?? null,
      metadata: {
        width: probed?.width ?? query.width,
        height: probed?.height ?? query.height,
        variants: variants.map(({ width, height, sizeBytes }) => ({ width, height, sizeBytes })),
      },
      createdBy: userId,
    });

    return toAsset(row);
  }

  async uploadFile(
    workspaceId: WorkspaceId,
    userId: UserId,
    bytes: Buffer,
    query: FileUploadQuery,
  ): Promise<Asset> {
    if (bytes.length === 0 || bytes.length > MAX_FILE_BYTES) {
      throw new UploadTooLargeError(bytes.length, MAX_FILE_BYTES);
    }

    const imageType = sniffImageType(bytes);
    const imageLimitBytes = imageLimitOf(await this.instance.getSettings());
    if (imageType !== null && bytes.length <= imageLimitBytes) {
      return this.upload(workspaceId, userId, bytes, { filename: query.filename });
    }
    const mimeType: AssetMimeType = isPdf(bytes)
      ? 'application/pdf'
      : (imageType ?? 'application/octet-stream');

    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const existing = await this.assets.findByHash(workspaceId, sha256);
    if (existing !== null) return toAsset(existing);

    const pages = mimeType === 'application/pdf' ? await this.renderFirstPageVariants(bytes) : [];

    const storageKey = `assets/${workspaceId}/${sha256}`;
    await this.storage.put(storageKey, bytes, mimeType);
    for (const page of pages) {
      await this.storage.put(variantKey(storageKey, page.width), page.bytes, 'image/webp');
    }

    const widest = pages.at(-1);
    const row = await this.assets.insert({
      id: newAssetId(),
      workspaceId,
      sha256,
      mimeType,
      sizeBytes: bytes.length,
      storageKey,
      originalFilename: query.filename,
      metadata:
        widest === undefined
          ? {}
          : {
              width: widest.width,
              height: widest.height,
              variants: pages.map(({ width, height, sizeBytes }) => ({ width, height, sizeBytes })),
            },
      createdBy: userId,
    });

    return toAsset(row);
  }

  private async renderFirstPageVariants(pdf: Buffer): Promise<RenderedVariant[]> {
    try {
      return await pageVariants(await renderFirstPage(pdf));
    } catch (error: unknown) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        if (!this.hasWarnedNoPoppler) {
          this.logger.warn('pdftoppm is not installed: PDFs are stored without their first page');
          this.hasWarnedNoPoppler = true;
        }
      } else {
        this.logger.warn(`Storing a PDF without its first page: ${String(error)}`);
      }
      return [];
    }
  }

  async importFromUrl(workspaceId: WorkspaceId, userId: UserId, rawUrl: string): Promise<Asset> {
    const target = parseUrl(rawUrl);
    if (target === null) throw new LinkUnreachableError();

    const answer = await this.fetchImage(target);
    const image =
      sniffImageType(answer.body) === null ? await this.fetchPictureNamedBy(answer) : answer;

    if (!image.isComplete) throw new LinkUnreachableError();

    return this.upload(workspaceId, userId, image.body, { filename: filenameOf(image.url) });
  }

  private async fetchPictureNamedBy(page: FetchedResource): Promise<FetchedResource> {
    const imageUrl = readPageMetadata(page.body.toString('utf8'), page.url).imageUrl;
    const source = imageUrl === null ? null : parseUrl(imageUrl);

    if (source === null) throw new UploadTypeNotAllowedError();

    return this.fetchImage(source);
  }

  private async fetchImage(url: URL) {
    try {
      return await fetchResource(url, IMAGE_ACCEPT, IMAGE_LIMITS);
    } catch (error: unknown) {
      this.logger.warn(`Could not fetch ${url.origin}: ${String(error)}`);
      // The caller learns nothing about where the fetch stopped.
      throw new LinkUnreachableError();
    }
  }

  private async renderVariantsOrNone(
    bytes: Buffer,
    probed: ProbedImage | null,
  ): Promise<RenderedVariant[]> {
    if (probed === null) return [];

    try {
      return await renderVariants(bytes, probed);
    } catch (error: unknown) {
      this.logger.warn(`Storing an upload without renditions: ${String(error)}`);
      return [];
    }
  }

  async content(
    id: AssetId,
    wantedWidth?: number,
    range?: { start: number; end?: number },
  ): Promise<AssetContent> {
    const row = await this.assets.findById(id);
    if (row === null) throw new AssetNotFoundError(id);

    const asset = toAsset(row);
    const variants = asset.metadata.variants ?? [];
    let variant = chooseVariant(variants, wantedWidth);
    if (variant === null && wantedWidth !== undefined && !isImageType(asset.mimeType)) {
      variant = variants.at(-1) ?? null;
      if (variant === null) throw new AssetNotFoundError(id);
    }

    // HTTP allows ignoring a range that starts past the end and answering the whole.
    if (variant === null && range !== undefined && range.start < asset.sizeBytes) {
      const part = await this.storage.getRange(row.storageKey, range.start, range.end);
      return {
        asset,
        stream: part.stream,
        contentType: asset.mimeType,
        sizeBytes: part.last - part.first + 1,
        etag: `"${asset.sha256}"`,
        range: part,
      };
    }

    return variant === null
      ? {
          asset,
          stream: await this.storage.getStream(row.storageKey),
          contentType: asset.mimeType,
          sizeBytes: asset.sizeBytes,
          etag: `"${asset.sha256}"`,
        }
      : {
          asset,
          stream: await this.storage.getStream(variantKey(row.storageKey, variant.width)),
          contentType: 'image/webp',
          sizeBytes: variant.sizeBytes,
          etag: variantEtag(asset.sha256, variant),
        };
  }
}

const isImageType = (mimeType: string): boolean =>
  (IMAGE_MIME_TYPES as readonly string[]).includes(mimeType);

const variantEtag = (sha256: string, variant: AssetVariant): string =>
  `"${sha256}-w${variant.width}"`;

const parseUrl = (value: string): URL | null => {
  try {
    const url = new URL(value);
    return isFetchableUrl(url) ? url : null;
  } catch {
    return null;
  }
};

const MAX_FILENAME_LENGTH = 255;

const filenameOf = (url: URL): string => {
  const lastSegment = url.pathname.split('/').pop();
  return lastSegment === undefined || lastSegment === ''
    ? 'image'
    : lastSegment.slice(0, MAX_FILENAME_LENGTH);
};

export const toAsset = (row: AssetRow): Asset => ({
  id: row.id as AssetId,
  workspaceId: row.workspaceId as WorkspaceId,
  sha256: row.sha256,
  mimeType: row.mimeType,
  sizeBytes: row.sizeBytes,
  originalFilename: row.originalFilename,
  metadata: row.metadata,
  createdBy: row.createdBy as UserId,
  createdAt: row.createdAt.toISOString(),
});
