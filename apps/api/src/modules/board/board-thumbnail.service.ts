import {
  MAX_THUMBNAIL_BYTES,
  THUMBNAIL_SIZE,
  type BoardId,
  type ThumbnailTheme,
  type WorkspaceId,
} from '@moodynote/shared-types';
import { Injectable } from '@nestjs/common';
import type { Readable } from 'node:stream';
import sharp from 'sharp';
import {
  AssetNotFoundError,
  BoardNotFoundError,
  UploadTooLargeError,
  UploadTypeNotAllowedError,
} from '../../common/errors/app-error';
import { StorageService } from '../../storage/storage.service';
import { sniffImageType } from '../asset/image-type';
import { RealtimeNotifier } from '../realtime/realtime-notifier';
import { BoardRepository } from './board.repository';

const THUMBNAIL_QUALITY = 82;

export const thumbnailStorageKey = (boardId: string, theme: ThumbnailTheme): string =>
  `thumbnails/${boardId}/${theme}`;

@Injectable()
export class BoardThumbnailService {
  constructor(
    private readonly boards: BoardRepository,
    private readonly storage: StorageService,
    private readonly realtime: RealtimeNotifier,
  ) {}

  async store(boardId: BoardId, theme: ThumbnailTheme, bytes: Buffer): Promise<void> {
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_THUMBNAIL_BYTES) {
      throw new UploadTooLargeError(bytes.byteLength, MAX_THUMBNAIL_BYTES);
    }
    // sharp is only given bytes that sniff as a known image type.
    if (sniffImageType(bytes) === null) throw new UploadTypeNotAllowedError();
    if ((await this.boards.findById(boardId)) === null) throw new BoardNotFoundError(boardId);

    const rendered = await sharp(bytes)
      .resize(THUMBNAIL_SIZE.width, THUMBNAIL_SIZE.height, { fit: 'inside' })
      .webp({ quality: THUMBNAIL_QUALITY, alphaQuality: 90 })
      .toBuffer();
    await this.storage.put(thumbnailStorageKey(boardId, theme), rendered, 'image/webp');

    const row = await this.boards.bumpThumbnail(boardId);
    if (row === null) throw new BoardNotFoundError(boardId);
    await this.notifyBoardsChanged(row.workspaceId as WorkspaceId);
  }

  // The stored pictures stay in place; nothing reads them while the version is null.
  async clear(boardId: BoardId): Promise<void> {
    const row = await this.boards.clearThumbnail(boardId);
    if (row === null) throw new BoardNotFoundError(boardId);
    await this.notifyBoardsChanged(row.workspaceId as WorkspaceId);
  }

  private async notifyBoardsChanged(workspaceId: WorkspaceId): Promise<void> {
    const boardIds = (await this.boards.listByWorkspace(workspaceId)).map(
      ({ id }) => id as BoardId,
    );
    await this.realtime.boardsChanged(workspaceId, boardIds);
  }

  async version(boardId: BoardId): Promise<number> {
    const row = await this.boards.findById(boardId);
    if (row?.thumbnailVersion == null) throw new AssetNotFoundError();
    return row.thumbnailVersion;
  }

  async versionInTrash(workspaceId: WorkspaceId, boardId: BoardId): Promise<number> {
    const row = await this.boards.findTrashed(workspaceId, boardId);
    if (row?.thumbnailVersion == null) throw new AssetNotFoundError();
    return row.thumbnailVersion;
  }

  content(boardId: BoardId, theme: ThumbnailTheme): Promise<Readable> {
    return this.storage.getStream(thumbnailStorageKey(boardId, theme));
  }
}
