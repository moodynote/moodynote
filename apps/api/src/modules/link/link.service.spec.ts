import type { LinkPreview } from '@moodynote/shared-types';
import { LinkUnreachableError } from '../../common/errors/app-error';
import { LinkService, oembedAddress } from './link.service';

const WORKSPACE_ID = 'workspace' as never;
const USER_ID = 'user' as never;

// RFC 2606 reserves .invalid, so this host never resolves.
const UNREACHABLE_URL = 'https://moodynote-nothing-here.invalid/page';

const cachedPreview: LinkPreview = {
  url: UNREACHABLE_URL,
  title: 'A page',
  description: null,
  siteName: null,
  imageAssetId: null,
  iconAssetId: null,
  fetchedAt: '2026-08-04T12:00:00.000Z',
};

const buildServiceWithCache = (cachedValue: string | null) => {
  const redis = {
    get: jest.fn().mockResolvedValue(cachedValue),
    set: jest.fn().mockResolvedValue('OK'),
  };
  const assets = { importFromUrl: jest.fn().mockRejectedValue(new LinkUnreachableError()) };

  return { service: new LinkService(redis as never, assets as never), redis };
};

describe('LinkService.preview', () => {
  it('answers from the cache without going anywhere', async () => {
    const { service } = buildServiceWithCache(JSON.stringify(cachedPreview));

    await expect(service.preview(WORKSPACE_ID, USER_ID, UNREACHABLE_URL)).resolves.toEqual(
      cachedPreview,
    );
  });

  it('treats an entry written before a field existed as a miss', async () => {
    const { iconAssetId: _, ...previewMissingIcon } = cachedPreview;
    const { service } = buildServiceWithCache(JSON.stringify(previewMissingIcon));

    await expect(service.preview(WORKSPACE_ID, USER_ID, UNREACHABLE_URL)).rejects.toThrow(
      LinkUnreachableError,
    );
  });

  it('treats anything else in the cache as a miss rather than a failure', async () => {
    const { service } = buildServiceWithCache('not json at all');

    await expect(service.preview(WORKSPACE_ID, USER_ID, UNREACHABLE_URL)).rejects.toThrow(
      LinkUnreachableError,
    );
  });

  it('refuses a URL it would never fetch, before touching the cache', async () => {
    const { service, redis } = buildServiceWithCache(null);

    await expect(service.preview(WORKSPACE_ID, USER_ID, 'file:///etc/passwd')).rejects.toThrow(
      LinkUnreachableError,
    );
    expect(redis.get).not.toHaveBeenCalled();
  });
});

describe('oembedAddress', () => {
  it('asks YouTube and Vimeo for what a video is, and nobody else', () => {
    expect(oembedAddress(new URL('https://youtu.be/aqz-KE-bpKQ'))?.toString()).toBe(
      'https://www.youtube.com/oembed?format=json&url=https%3A%2F%2Fyoutu.be%2Faqz-KE-bpKQ',
    );
    expect(oembedAddress(new URL('https://www.youtube.com/watch?v=x'))?.hostname).toBe(
      'www.youtube.com',
    );
    expect(oembedAddress(new URL('https://vimeo.com/76979871'))?.pathname).toBe('/api/oembed.json');
    expect(oembedAddress(new URL('https://example.com/watch?v=x'))).toBeNull();
    expect(oembedAddress(new URL('https://wwwxyoutube.com/watch?v=x'))).toBeNull();
  });
});
