import {
  DEFAULT_PALETTE,
  THUMBNAIL_SIZE,
  THUMBNAIL_THEMES,
  type BoardId,
} from '@moodynote/shared-types';
import { z } from 'zod';
import { apiRequest, apiRequestBytes } from '../../lib/api-client';
import type { CanvasElement } from '../board/canvas/elements';
import { exportRegion } from './region';
import { blobOf, copyBoard, drawCopy } from './snapshot';

const PICTURE_MARGIN = 16;

/** Pixels per board unit. */
export const pictureRatio = (region: { width: number; height: number }): number =>
  Math.min(THUMBNAIL_SIZE.width / region.width, THUMBNAIL_SIZE.height / region.height);

const centreInThumbnail = (source: HTMLCanvasElement): HTMLCanvasElement => {
  const canvas = document.createElement('canvas');
  canvas.width = THUMBNAIL_SIZE.width;
  canvas.height = THUMBNAIL_SIZE.height;
  canvas
    .getContext('2d')
    ?.drawImage(
      source,
      Math.round((THUMBNAIL_SIZE.width - source.width) / 2),
      Math.round((THUMBNAIL_SIZE.height - source.height) / 2),
    );
  return canvas;
};

export const sendBoardPictures = (
  boardId: BoardId,
  world: HTMLElement,
  scale: number,
  elements: readonly CanvasElement[],
): Promise<void> => {
  if (elements.length === 0) {
    return apiRequest(`/boards/${boardId}/thumbnail`, {
      method: 'DELETE',
      schema: z.unknown(),
    }).then(() => undefined);
  }
  const region = exportRegion(elements, null, PICTURE_MARGIN);
  const copy = copyBoard({ world, scale, region, ratio: pictureRatio(region) });
  return (async () => {
    for (const theme of THUMBNAIL_THEMES) {
      const picture = await drawCopy(copy, { theme, palette: DEFAULT_PALETTE, ground: false });
      // Browsers that cannot encode WebP fall back to PNG; the server converts either to WebP.
      const blob = await blobOf(centreInThumbnail(picture.canvas), 'image/webp', 0.9);
      await apiRequestBytes(`/boards/${boardId}/thumbnail/${theme}`, {
        method: 'PUT',
        payload: new Uint8Array(await blob.arrayBuffer()),
      });
    }
  })();
};
