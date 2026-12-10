import {
  linkPreviewSchema,
  type AssetId,
  type LinkPreview,
  type UserId,
  type WorkspaceId,
} from '@moodynote/shared-types';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { createHash } from 'node:crypto';
import { LinkUnreachableError } from '../../common/errors/app-error';
import { isFetchableUrl } from '../../common/outbound/address-policy';
import {
  conventionalIconUrl,
  readIconUrls,
  readPageMetadata,
} from '../../common/outbound/open-graph';
import { fetchResource, type FetchLimits } from '../../common/outbound/outbound-fetch';
import { REDIS } from '../../redis/redis.module';
import { AssetService } from '../asset/asset.service';

const CACHE_TTL_SECONDS = 60 * 60 * 24;

const PAGE_LIMITS: FetchLimits = {
  maxBytes: 2 * 1024 * 1024,
  timeoutMs: 8_000,
  maxRedirects: 5,
  onIncomplete: 'keep',
};

const PAGE_ACCEPT = 'text/html,application/xhtml+xml';

// YouTube answers a server in Europe with its consent page, so a video is read through oEmbed.
export const oembedAddress = (target: URL): URL | null => {
  const host = target.hostname.toLowerCase().replace(/^(www|m)\./, '');
  const encodedUrl = encodeURIComponent(target.toString());
  if (host === 'youtube.com' || host === 'youtu.be') {
    return new URL(`https://www.youtube.com/oembed?format=json&url=${encodedUrl}`);
  }
  if (host === 'vimeo.com') return new URL(`https://vimeo.com/api/oembed.json?url=${encodedUrl}`);
  return null;
};

const MAX_ICON_ATTEMPTS = 3;

@Injectable()
export class LinkService {
  private readonly logger = new Logger(LinkService.name);

  constructor(
    @Inject(REDIS) private readonly redis: Redis,
    private readonly assets: AssetService,
  ) {}

  async preview(workspaceId: WorkspaceId, userId: UserId, rawUrl: string): Promise<LinkPreview> {
    const target = parseUrl(rawUrl);
    if (target === null) throw new LinkUnreachableError();

    const key = cacheKey(workspaceId, target);
    const cached = await this.readCache(key);
    if (cached !== null) return cached;

    const preview = await this.fetchPreview(workspaceId, userId, target);
    await this.redis.set(key, JSON.stringify(preview), 'EX', CACHE_TTL_SECONDS);

    return preview;
  }

  private async fetchPreview(
    workspaceId: WorkspaceId,
    userId: UserId,
    target: URL,
  ): Promise<LinkPreview> {
    const [page, video] = await Promise.all([this.fetchPage(target), this.readOembed(target)]);
    const metadata =
      page === null ? null : readPageMetadata(decodeBody(page.body, page.contentType), page.url);

    const finalUrl = page?.url ?? target;
    const iconUrls =
      page === null
        ? [conventionalIconUrl(finalUrl)]
        : [...readIconUrls(page.body.toString('utf8'), page.url), conventionalIconUrl(finalUrl)];

    const [imageAssetId, iconAssetId] = await Promise.all([
      this.storeImage(workspaceId, userId, metadata?.imageUrl ?? video?.imageUrl ?? null),
      this.storeFirstIcon(workspaceId, userId, iconUrls),
    ]);

    if (page === null && iconAssetId === null && video === null) throw new LinkUnreachableError();

    return {
      url: finalUrl.toString(),
      title: video?.title ?? metadata?.title ?? null,
      description: metadata?.description ?? null,
      siteName: metadata?.siteName ?? null,
      imageAssetId,
      iconAssetId,
      fetchedAt: new Date().toISOString(),
    };
  }

  private async readOembed(
    target: URL,
  ): Promise<{ title: string | null; imageUrl: string | null } | null> {
    const oembedUrl = oembedAddress(target);
    if (oembedUrl === null) return null;
    try {
      const response = await fetchResource(oembedUrl, 'application/json', PAGE_LIMITS);
      const body: unknown = JSON.parse(response.body.toString('utf8'));
      if (typeof body !== 'object' || body === null) return null;
      const { title, thumbnail_url: imageUrl } = body as Record<string, unknown>;
      return {
        title: typeof title === 'string' && title !== '' ? title.slice(0, 500) : null,
        imageUrl: typeof imageUrl === 'string' ? imageUrl : null,
      };
    } catch (error: unknown) {
      this.logger.warn(`Could not read the oEmbed of ${target.origin}: ${String(error)}`);
      return null;
    }
  }

  private async fetchPage(target: URL) {
    try {
      return await fetchResource(target, PAGE_ACCEPT, PAGE_LIMITS);
    } catch (error: unknown) {
      this.logger.warn(`Could not read ${target.origin}: ${String(error)}`);
      return null;
    }
  }

  private async storeFirstIcon(
    workspaceId: WorkspaceId,
    userId: UserId,
    candidates: string[],
  ): Promise<AssetId | null> {
    for (const candidate of candidates.slice(0, MAX_ICON_ATTEMPTS)) {
      const assetId = await this.storeImage(workspaceId, userId, candidate);
      if (assetId !== null) return assetId;
    }
    return null;
  }

  private async storeImage(
    workspaceId: WorkspaceId,
    userId: UserId,
    imageUrl: string | null,
  ): Promise<AssetId | null> {
    if (imageUrl === null) return null;

    try {
      const asset = await this.assets.importFromUrl(workspaceId, userId, imageUrl);
      return asset.id;
    } catch (error: unknown) {
      this.logger.warn(`Link card kept without ${imageUrl}: ${String(error)}`);
      return null;
    }
  }

  private async readCache(key: string): Promise<LinkPreview | null> {
    try {
      const cachedJson = await this.redis.get(key);
      if (cachedJson === null) return null;

      const parsed = linkPreviewSchema.safeParse(JSON.parse(cachedJson));
      return parsed.success ? parsed.data : null;
    } catch (error: unknown) {
      this.logger.warn(`Ignoring the link cache: ${String(error)}`);
      return null;
    }
  }
}

const parseUrl = (value: string): URL | null => {
  try {
    const url = new URL(value);
    return isFetchableUrl(url) ? url : null;
  } catch {
    return null;
  }
};

// Hashed: Redis keys show up in logs, and the URL does not belong there.
const cacheKey = (workspaceId: WorkspaceId, url: URL): string =>
  `link:${workspaceId}:${createHash('sha256').update(url.toString()).digest('hex')}`;

const decodeBody = (body: Buffer, contentType: string | null): string => {
  const declaredCharset = /charset=["']?([\w-]+)/i.exec(contentType ?? '')?.[1];

  try {
    return new TextDecoder(declaredCharset ?? 'utf-8').decode(body);
  } catch {
    return body.toString('utf8');
  }
};
