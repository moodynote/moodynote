import {
  IMAGE_MIME_TYPES,
  MAX_IMAGE_BYTES,
  assetSchema,
  type Asset,
  type ImageMimeType,
  type WorkspaceId,
} from '@moodynote/shared-types';
import { useCallback, useState } from 'react';
import { apiRequest, apiUploadBytes, apiUploadFile } from '../../lib/api-client';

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
export const isUploadableImage = (file: File): boolean =>
  file.size > 0 &&
  file.size <= MAX_IMAGE_BYTES &&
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

export type UploadState = {
  pendingCount: number;
  error: unknown;
  sendImage: (workspaceId: WorkspaceId, file: File) => Promise<Asset | null>;
  sendFile: (workspaceId: WorkspaceId, file: File) => Promise<Asset | null>;
  sendVideo: (workspaceId: WorkspaceId, file: File) => Promise<Asset | null>;
  sendUrl: (workspaceId: WorkspaceId, url: string) => Promise<Asset | null>;
};

export const useUpload = (): UploadState => {
  const [pendingCount, setPending] = useState(0);
  const [error, setError] = useState<unknown>(null);

  const sendImage = useCallback(
    async (workspaceId: WorkspaceId, file: File): Promise<Asset | null> => {
      if (!isUploadableImage(file)) return null;

      setPending((count) => count + 1);

      try {
        const bytes = await file.arrayBuffer();
        const query = new URLSearchParams({ workspaceId, filename: file.name });

        const asset = await apiUploadBytes(
          `/assets?${query.toString()}`,
          new Uint8Array(bytes),
          assetSchema,
        );
        setError(null);
        return asset;
      } catch (cause: unknown) {
        setError(cause);
        return null;
      } finally {
        setPending((count) => Math.max(0, count - 1));
      }
    },
    [],
  );

  const sendFile = useCallback(
    async (workspaceId: WorkspaceId, file: File): Promise<Asset | null> => {
      setPending((count) => count + 1);

      try {
        const bytes = await file.arrayBuffer();
        const query = new URLSearchParams({ workspaceId, filename: file.name.slice(0, 255) });
        const asset = await apiUploadBytes(
          `/assets/files?${query.toString()}`,
          new Uint8Array(bytes),
          assetSchema,
        );
        setError(null);
        return asset;
      } catch (cause: unknown) {
        setError(cause);
        return null;
      } finally {
        setPending((count) => Math.max(0, count - 1));
      }
    },
    [],
  );

  const sendUrl = useCallback(
    async (workspaceId: WorkspaceId, url: string): Promise<Asset | null> => {
      setPending((count) => count + 1);

      try {
        const asset = await apiRequest('/assets/from-url', {
          method: 'POST',
          body: { workspaceId, url },
          schema: assetSchema,
        });
        setError(null);
        return asset;
      } catch (cause: unknown) {
        setError(cause);
        return null;
      } finally {
        setPending((count) => Math.max(0, count - 1));
      }
    },
    [],
  );

  const sendVideo = useCallback(
    async (workspaceId: WorkspaceId, file: File): Promise<Asset | null> => {
      setPending((count) => count + 1);
      try {
        const query = new URLSearchParams({
          workspaceId,
          filename: (file.name === '' ? 'video' : file.name).slice(0, 255),
        });
        const asset = await apiUploadFile(`/assets/videos?${query.toString()}`, file, assetSchema);
        setError(null);
        return asset;
      } catch (cause: unknown) {
        setError(cause);
        return null;
      } finally {
        setPending((count) => Math.max(0, count - 1));
      }
    },
    [],
  );

  return { pendingCount, error, sendImage, sendFile, sendVideo, sendUrl };
};
