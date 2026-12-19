import { MAX_FILE_BYTES, MAX_IMAGE_BYTES } from '@moodynote/shared-types';
import { Readable } from 'node:stream';
import sharp from 'sharp';
import { AssetNotFoundError, UploadTooLargeError } from '../../common/errors/app-error';
import { AssetService } from './asset.service';
import { renderFirstPage } from './pdf-preview';
import type * as Preview from './pdf-preview';

jest.mock('./pdf-preview', () => ({
  ...jest.requireActual<typeof Preview>('./pdf-preview'),
  renderFirstPage: jest.fn(),
}));

const renderFirstPageMock = renderFirstPage as jest.MockedFunction<typeof renderFirstPage>;

const WORKSPACE = 'workspace' as never;
const USER = 'user' as never;
const PDF = Buffer.from('%PDF-1.4\n% a page, as far as these tests are concerned\n');

const drawA4Page = (): Promise<Buffer> =>
  sharp({ create: { width: 724, height: 1024, channels: 3, background: '#f0f0f0' } })
    .png()
    .toBuffer();

const instanceWithLimit = (imageBytes: number) => ({
  getSettings: jest.fn().mockResolvedValue({ uploadLimits: { imageBytes } }),
});

const createService = (imageLimitBytes = MAX_IMAGE_BYTES) => {
  const rows = new Map<string, Record<string, unknown>>();
  const assets = {
    findByHash: jest.fn().mockResolvedValue(null),
    findById: jest.fn((id: string) => rows.get(id) ?? null),
    insert: jest.fn((row: Record<string, unknown>) => {
      const stored = { ...row, createdAt: new Date() };
      rows.set(row.id as string, stored);
      return stored;
    }),
  };
  const storage = {
    put: jest.fn().mockResolvedValue(undefined),
    getStream: jest.fn(() => Readable.from([])),
  };
  const instance = instanceWithLimit(imageLimitBytes);
  return {
    service: new AssetService(assets as never, storage as never, instance as never),
    storage,
  };
};

describe('AssetService.uploadFile', () => {
  beforeEach(() => renderFirstPageMock.mockReset());

  it('keeps bytes it cannot name as bytes, to be saved and never read', async () => {
    const { service: assets } = createService();
    const asset = await assets.uploadFile(WORKSPACE, USER, Buffer.from('<svg onload=x>'), {
      filename: 'trap.svg',
    });

    expect(asset.mimeType).toBe('application/octet-stream');
    expect(asset.originalFilename).toBe('trap.svg');
    expect(asset.metadata).toEqual({});
    expect(renderFirstPageMock).not.toHaveBeenCalled();
  });

  it('gives a PDF the renditions of its first page, the page itself the widest', async () => {
    renderFirstPageMock.mockResolvedValue(await drawA4Page());
    const { service: assets, storage } = createService();

    const asset = await assets.uploadFile(WORKSPACE, USER, PDF, { filename: 'brief.pdf' });

    expect(asset.mimeType).toBe('application/pdf');
    expect(asset.metadata.variants?.map((variant) => variant.width)).toEqual([320, 724]);
    expect(asset.metadata).toMatchObject({ width: 724, height: 1024 });
    expect(storage.put).toHaveBeenCalledTimes(3);
  });

  it('stores a PDF whose page cannot be drawn, without it', async () => {
    renderFirstPageMock.mockRejectedValue(
      Object.assign(new Error('spawn pdftoppm ENOENT'), { code: 'ENOENT' }),
    );
    const { service: assets, storage } = createService();

    const asset = await assets.uploadFile(WORKSPACE, USER, PDF, { filename: 'brief.pdf' });

    expect(asset.mimeType).toBe('application/pdf');
    expect(asset.metadata).toEqual({});
    expect(storage.put).toHaveBeenCalledTimes(1);
  });

  it('stores an image chosen as a file as an image', async () => {
    const png = await sharp({
      create: { width: 640, height: 480, channels: 3, background: '#336699' },
    })
      .png()
      .toBuffer();
    const { service: assets } = createService();

    const asset = await assets.uploadFile(WORKSPACE, USER, png, { filename: 'ref.png' });

    expect(asset.mimeType).toBe('image/png');
    expect(asset.originalFilename).toBe('ref.png');
  });

  it('stores an image over the limit of the instance as a plain file', async () => {
    const image = await drawA4Page();
    const { service: assets, storage } = createService(image.length - 1);

    const asset = await assets.uploadFile(WORKSPACE, USER, image, { filename: 'poster.png' });

    expect(asset.mimeType).toBe('image/png');
    expect(asset.metadata).toEqual({});
    expect(storage.put).toHaveBeenCalledTimes(1);
  });

  it('refuses a file over the ceiling, and an empty one', async () => {
    const { service: assets } = createService();
    await expect(
      assets.uploadFile(WORKSPACE, USER, Buffer.alloc(MAX_FILE_BYTES + 1), { filename: 'big.zip' }),
    ).rejects.toBeInstanceOf(UploadTooLargeError);
    await expect(
      assets.uploadFile(WORKSPACE, USER, Buffer.alloc(0), { filename: 'empty.zip' }),
    ).rejects.toBeInstanceOf(UploadTooLargeError);
  });
});

describe('AssetService.content, for a file', () => {
  beforeEach(() => renderFirstPageMock.mockReset());

  it('answers a request for a picture wider than the page with the page, never the PDF', async () => {
    renderFirstPageMock.mockResolvedValue(await drawA4Page());
    const { service: assets } = createService();
    const asset = await assets.uploadFile(WORKSPACE, USER, PDF, { filename: 'brief.pdf' });

    const content = await assets.content(asset.id, 1024);

    expect(content.contentType).toBe('image/webp');
    expect(content.etag).toContain('-w724');
  });

  it('has no picture to give for a file without one', async () => {
    const { service: assets } = createService();
    const asset = await assets.uploadFile(WORKSPACE, USER, Buffer.from('PK\u0003\u0004'), {
      filename: 'kit.zip',
    });

    await expect(assets.content(asset.id, 320)).rejects.toBeInstanceOf(AssetNotFoundError);
    expect((await assets.content(asset.id)).contentType).toBe('application/octet-stream');
  });
});
