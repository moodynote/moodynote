import {
  IMAGE_MIME_TYPES,
  MAX_FILE_BYTES,
  MAX_IMAGE_BYTES,
  MAX_VIDEO_BYTES,
  assetSchema,
  type Asset,
  type ImageMimeType,
  type WorkspaceId,
} from '@moodynote/shared-types';
import type { TFunction } from 'i18next';
import { useCallback, useState } from 'react';
import { ApiRequestError, apiRequest, apiUploadBytes, apiUploadFile } from '../../lib/api-client';
import { errorMessage } from '../../lib/error-message';
import { useAuthCapabilities } from '../auth/use-auth';
import { formatSize } from './canvas/files';

const ACCEPTED_MIME_TYPES = new Set<string>(IMAGE_MIME_TYPES);

const EXTENSIONS_BY_MIME_TYPE: Record<ImageMimeType, readonly string[]> = {
  'image/jpeg': ['.jpg', '.jpeg'],
  'image/png': ['.png'],
  'image/gif': ['.gif'],
  'image/webp': ['.webp'],
  'image/avif': ['.avif'],
  'image/x-icon': ['.ico'],
};

const ACCEPTED_EXTENSIONS = Object.values(EXTENSIONS_BY_MIME_TYPE).flat();

export const IMAGE_ACCEPT = [...IMAGE_MIME_TYPES, ...ACCEPTED_EXTENSIONS].join(',');

const hasImageExtension = (name: string): boolean =>
  ACCEPTED_EXTENSIONS.some((extension) => name.toLowerCase().endsWith(extension));

// Type or name: on Windows the browser takes the type from the registry, often leaving it empty.
export const isUploadableImage = (file: File, limitBytes: number): boolean =>
  file.size > 0 &&
  file.size <= limitBytes &&
  (ACCEPTED_MIME_TYPES.has(file.type) || hasImageExtension(file.name));

export const looksLikeImageUrl = (value: string): boolean => {
  try {
    return hasImageExtension(new URL(value).pathname);
  } catch {
    return false;
  }
};

export const readDimensions = (file: File): Promise<{ width: number; height: number } | null> =>
  new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const image = new Image();

    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: image.naturalWidth, height: image.naturalHeight });
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    image.src = url;
  });

export type UploadKind = 'image' | 'video' | 'file';

export const useImageLimitBytes = (): number =>
  useAuthCapabilities().data?.imageLimitBytes ?? MAX_IMAGE_BYTES;

export const uploadLimitBytes = (kind: UploadKind, imageLimitBytes: number): number => {
  switch (kind) {
    case 'image':
      return imageLimitBytes;
    case 'video':
      return MAX_VIDEO_BYTES;
    case 'file':
      return MAX_FILE_BYTES;
  }
};

const tooLargeMessage = (limitBytes: number, t: TFunction): string =>
  t('upload.tooLarge', { limit: formatSize(limitBytes).replace('.0 ', ' ') });

/** Why a file is not worth sending, or null when it can go. */
export const uploadRefusal = (file: File, limitBytes: number, t: TFunction): string | null => {
  if (file.size === 0) return t('upload.empty');
  if (file.size > limitBytes) return tooLargeMessage(limitBytes, t);

  return null;
};

export const uploadFailure = (error: unknown, t: TFunction): string => {
  if (!(error instanceof ApiRequestError)) return t('upload.failed');

  const limitBytes = error.details?.limitBytes;
  const isOverLimit = error.code === 'UPLOAD_TOO_LARGE' && typeof limitBytes === 'number';
  if (isOverLimit && limitBytes > 0) return tooLargeMessage(limitBytes, t);

  return errorMessage(error, t);
};

export type UploadState = {
  pendingCount: number;
  sendImage: (workspaceId: WorkspaceId, file: File) => Promise<Asset>;
  sendFile: (workspaceId: WorkspaceId, file: File) => Promise<Asset>;
  sendVideo: (workspaceId: WorkspaceId, file: File) => Promise<Asset>;
  sendUrl: (workspaceId: WorkspaceId, url: string) => Promise<Asset | null>;
};

export const useUpload = (): UploadState => {
  const [pendingCount, setPending] = useState(0);

  const countPending = useCallback(async (send: () => Promise<Asset>): Promise<Asset> => {
    setPending((count) => count + 1);
    try {
      return await send();
    } finally {
      setPending((count) => Math.max(0, count - 1));
    }
  }, []);

  const sendImage = useCallback(
    (workspaceId: WorkspaceId, file: File) =>
      countPending(async () => {
        const bytes = await file.arrayBuffer();
        const query = new URLSearchParams({ workspaceId, filename: file.name });

        return apiUploadBytes(`/assets?${query.toString()}`, new Uint8Array(bytes), assetSchema);
      }),
    [countPending],
  );

  const sendFile = useCallback(
    (workspaceId: WorkspaceId, file: File) =>
      countPending(async () => {
        const bytes = await file.arrayBuffer();
        const query = new URLSearchParams({ workspaceId, filename: file.name.slice(0, 255) });

        return apiUploadBytes(
          `/assets/files?${query.toString()}`,
          new Uint8Array(bytes),
          assetSchema,
        );
      }),
    [countPending],
  );

  const sendVideo = useCallback(
    (workspaceId: WorkspaceId, file: File) =>
      countPending(() => {
        const query = new URLSearchParams({
          workspaceId,
          filename: (file.name === '' ? 'video' : file.name).slice(0, 255),
        });

        return apiUploadFile(`/assets/videos?${query.toString()}`, file, assetSchema);
      }),
    [countPending],
  );

  const sendUrl = useCallback(
    (workspaceId: WorkspaceId, url: string) =>
      countPending(() =>
        apiRequest('/assets/from-url', {
          method: 'POST',
          body: { workspaceId, url },
          schema: assetSchema,
        }),
      ).catch(() => null),
    [countPending],
  );

  return { pendingCount, sendImage, sendFile, sendVideo, sendUrl };
};
