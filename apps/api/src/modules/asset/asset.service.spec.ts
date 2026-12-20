import { MAX_IMAGE_BYTES } from '@moodynote/shared-types';
import sharp from 'sharp';
import {
  LinkUnreachableError,
  UploadTooLargeError,
  UploadTypeNotAllowedError,
} from '../../common/errors/app-error';
import { fetchResource } from '../../common/outbound/outbound-fetch';
import { AssetService } from './asset.service';

jest.mock('../../common/outbound/outbound-fetch', () => ({ fetchResource: jest.fn() }));

const fetchResourceMock = fetchResource as jest.MockedFunction<typeof fetchResource>;

const WORKSPACE = 'workspace' as never;
const USER = 'user' as never;

const png = (): Promise<Buffer> =>
  sharp({ create: { width: 8, height: 8, channels: 3, background: '#404040' } })
    .png()
    .toBuffer();

const instanceWithLimit = (imageBytes: number) => ({
  getSettings: jest.fn().mockResolvedValue({ uploadLimits: { imageBytes } }),
});

const createService = (imageLimitBytes = MAX_IMAGE_BYTES) => {
  const assets = {
    findByHash: jest.fn().mockResolvedValue(null),
    insert: jest.fn((row: Record<string, unknown>) => ({ ...row, createdAt: new Date() })),
  };
  const storage = { put: jest.fn().mockResolvedValue(undefined) };

  const instance = instanceWithLimit(imageLimitBytes);
  return {
    service: new AssetService(assets as never, storage as never, instance as never),
    storage,
  };
};

const mockFetchResponse = async (url: string, body?: Buffer) => {
  fetchResourceMock.mockResolvedValue({
    url: new URL(url),
    contentType: 'image/png',
    body: body ?? (await png()),
    isComplete: true,
  });
};

describe('AssetService.upload', () => {
  it('refuses an image over the limit of the instance, and names the limit', async () => {
    const image = await png();
    const { service: assets, storage } = createService(image.length - 1);

    const refusal = await assets
      .upload(WORKSPACE, USER, image, {})
      .catch((error: unknown) => error);

    expect(refusal).toBeInstanceOf(UploadTooLargeError);
    expect(refusal).toMatchObject({ details: { limitBytes: image.length - 1 } });
    expect(storage.put).not.toHaveBeenCalled();
  });

  it('never takes more than the largest image it can read, whatever was saved', async () => {
    const { service: assets } = createService(MAX_IMAGE_BYTES * 4);

    await expect(
      assets.upload(WORKSPACE, USER, Buffer.alloc(MAX_IMAGE_BYTES + 1), {}),
    ).rejects.toBeInstanceOf(UploadTooLargeError);
  });
});

describe('AssetService.importFromUrl', () => {
  beforeEach(() => fetchResourceMock.mockReset());

  it('stores what came back, under the name the address ends with', async () => {
    await mockFetchResponse('https://cdn.example/photo.png');

    const asset = await createService().service.importFromUrl(
      WORKSPACE,
      USER,
      'https://cdn.example/photo.png',
    );

    expect(asset.mimeType).toBe('image/png');
    expect(asset.originalFilename).toBe('photo.png');
  });

  it('names the file from where the bytes actually came from', async () => {
    await mockFetchResponse('https://cdn.example/full/sunset.png');

    const asset = await createService().service.importFromUrl(
      WORKSPACE,
      USER,
      'https://site.example/image?id=41',
    );

    expect(asset.originalFilename).toBe('sunset.png');
  });

  it('follows a page to the one picture it says it is about', async () => {
    fetchResourceMock
      .mockResolvedValueOnce({
        url: new URL('https://en.example.org/wiki/File:Endfield.png'),
        contentType: 'text/html',
        body: Buffer.from(
          '<meta property="og:image" content="https://upload.example/c/Endfield.png?a=1&amp;b=2">',
          'utf8',
        ),
        isComplete: false,
      })
      .mockResolvedValueOnce({
        url: new URL('https://upload.example/c/Endfield.png'),
        contentType: 'image/png',
        body: await png(),
        isComplete: true,
      });

    const asset = await createService().service.importFromUrl(
      WORKSPACE,
      USER,
      'https://en.example.org/wiki/File:Endfield.png',
    );

    expect(asset.mimeType).toBe('image/png');
    expect(fetchResourceMock.mock.calls[1]?.[0].toString()).toBe(
      'https://upload.example/c/Endfield.png?a=1&b=2',
    );
  });

  it('refuses a page that names no picture at all', async () => {
    await mockFetchResponse(
      'https://site.example/cat.png',
      Buffer.from('<!doctype html><html>', 'utf8'),
    );
    const { service: assets, storage } = createService();

    await expect(
      assets.importFromUrl(WORKSPACE, USER, 'https://site.example/cat.png'),
    ).rejects.toThrow(UploadTypeNotAllowedError);
    expect(storage.put).not.toHaveBeenCalled();
  });

  it('refuses a picture that did not arrive whole', async () => {
    fetchResourceMock.mockResolvedValue({
      url: new URL('https://cdn.example/photo.png'),
      contentType: 'image/png',
      body: await png(),
      isComplete: false,
    });

    await expect(
      createService().service.importFromUrl(WORKSPACE, USER, 'https://cdn.example/photo.png'),
    ).rejects.toThrow(LinkUnreachableError);
  });

  it('refuses a page whose picture is another page', async () => {
    fetchResourceMock.mockResolvedValue({
      url: new URL('https://site.example/cat.png'),
      contentType: 'text/html',
      body: Buffer.from('<meta property="og:image" content="/also-a-page.png">', 'utf8'),
      isComplete: true,
    });

    await expect(
      createService().service.importFromUrl(WORKSPACE, USER, 'https://site.example/cat.png'),
    ).rejects.toThrow(UploadTypeNotAllowedError);
    expect(fetchResourceMock).toHaveBeenCalledTimes(2);
  });

  it('refuses a scheme it would never fetch, without opening anything', async () => {
    await expect(
      createService().service.importFromUrl(WORKSPACE, USER, 'file:///etc/passwd'),
    ).rejects.toThrow(LinkUnreachableError);
    expect(fetchResourceMock).not.toHaveBeenCalled();
  });

  it('answers the same way for anything it could not fetch', async () => {
    fetchResourceMock.mockRejectedValue(new Error('connect ECONNREFUSED 10.0.0.5:80'));

    await expect(
      createService().service.importFromUrl(WORKSPACE, USER, 'https://internal.example/logo.png'),
    ).rejects.toThrow(LinkUnreachableError);
  });
});
