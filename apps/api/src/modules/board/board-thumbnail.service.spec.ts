import { MAX_THUMBNAIL_BYTES, type BoardId, type WorkspaceId } from '@moodynote/shared-types';
import sharp from 'sharp';
import {
  AssetNotFoundError,
  BoardNotFoundError,
  UploadTooLargeError,
  UploadTypeNotAllowedError,
} from '../../common/errors/app-error';
import { BoardThumbnailService, thumbnailStorageKey } from './board-thumbnail.service';

const BOARD = '00000000-0000-4000-8000-000000000001' as BoardId;
const WORKSPACE = '00000000-0000-4000-8000-0000000000aa' as WorkspaceId;

type StorageWrite = { key: string; body: Buffer; contentType: string };

const setUp = ({ exists = true, trashed = false, version = null as number | null } = {}) => {
  const writes: StorageWrite[] = [];
  const told: { workspaceId: WorkspaceId; boards: readonly BoardId[] }[] = [];
  let currentVersion = version;
  const row = () => ({ id: BOARD, workspaceId: WORKSPACE, thumbnailVersion: currentVersion });
  const boards = {
    findById: () => Promise.resolve(exists ? row() : null),
    findTrashed: (workspaceId: WorkspaceId) =>
      Promise.resolve(trashed && workspaceId === WORKSPACE ? row() : null),
    bumpThumbnail: () => {
      currentVersion = (currentVersion ?? 0) + 1;
      return Promise.resolve(row());
    },
    clearThumbnail: () => {
      currentVersion = null;
      return Promise.resolve(exists ? row() : null);
    },
    listByWorkspace: () => Promise.resolve([row()]),
  } as never;
  const storage = {
    put: (key: string, body: Buffer, contentType: string) => {
      writes.push({ key, body, contentType });
      return Promise.resolve();
    },
    getStream: () => Promise.reject(new Error('not read in these tests')),
  } as never;
  const realtime = {
    boardsChanged: (workspaceId: WorkspaceId, ids: readonly BoardId[]) => {
      told.push({ workspaceId, boards: ids });
      return Promise.resolve();
    },
  } as never;
  return { service: new BoardThumbnailService(boards, storage, realtime), writes, told };
};

const drawBoardPicture = (width: number, height: number) =>
  sharp({
    create: { width, height, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([
      {
        input: { create: { width: 40, height: 30, channels: 4, background: '#f1c453' } },
        left: 10,
        top: 10,
      },
    ])
    .png()
    .toBuffer();

describe('BoardThumbnailService', () => {
  it('stores a picture as a WebP no larger than a portal needs, keeping its transparency', async () => {
    const { service, writes, told } = setUp();

    await service.store(BOARD, 'dark', await drawBoardPicture(1600, 896));

    expect(writes).toHaveLength(1);
    expect(writes[0]!.key).toBe(thumbnailStorageKey(BOARD, 'dark'));
    expect(writes[0]!.contentType).toBe('image/webp');
    const metadata = await sharp(writes[0]!.body).metadata();
    expect(metadata).toMatchObject({ format: 'webp', width: 400, height: 224, hasAlpha: true });
    expect(told).toEqual([{ workspaceId: WORKSPACE, boards: [BOARD] }]);
  });

  it('names the pictures by a version that moves with every one stored', async () => {
    const { service } = setUp({ version: 4 });

    await service.store(BOARD, 'light', await drawBoardPicture(400, 224));

    await expect(service.version(BOARD)).resolves.toBe(5);
  });

  it('forgets the pictures of a board emptied, and tells the open screens', async () => {
    const { service, told } = setUp({ version: 2 });

    await service.clear(BOARD);

    await expect(service.version(BOARD)).rejects.toBeInstanceOf(AssetNotFoundError);
    expect(told).toHaveLength(1);
  });

  it('answers a board with no pictures with a 404', async () => {
    await expect(setUp().service.version(BOARD)).rejects.toBeInstanceOf(AssetNotFoundError);
  });

  it('answers the picture of a board in the trash, through its own workspace alone', async () => {
    const elsewhere = '00000000-0000-4000-8000-0000000000bb' as WorkspaceId;
    const inTrash = setUp({ trashed: true, version: 3 }).service;

    await expect(inTrash.versionInTrash(WORKSPACE, BOARD)).resolves.toBe(3);
    await expect(inTrash.versionInTrash(elsewhere, BOARD)).rejects.toBeInstanceOf(
      AssetNotFoundError,
    );
    await expect(
      setUp({ version: 3 }).service.versionInTrash(WORKSPACE, BOARD),
    ).rejects.toBeInstanceOf(AssetNotFoundError);
    await expect(
      setUp({ trashed: true }).service.versionInTrash(WORKSPACE, BOARD),
    ).rejects.toBeInstanceOf(AssetNotFoundError);
  });

  it('refuses what is not a picture, a picture too heavy, and a board that is not there', async () => {
    await expect(
      setUp().service.store(BOARD, 'light', Buffer.from('<svg/>')),
    ).rejects.toBeInstanceOf(UploadTypeNotAllowedError);
    await expect(
      setUp().service.store(BOARD, 'light', Buffer.alloc(MAX_THUMBNAIL_BYTES + 1)),
    ).rejects.toBeInstanceOf(UploadTooLargeError);
    await expect(
      setUp({ exists: false }).service.store(BOARD, 'light', await drawBoardPicture(40, 40)),
    ).rejects.toBeInstanceOf(BoardNotFoundError);
  });
});
