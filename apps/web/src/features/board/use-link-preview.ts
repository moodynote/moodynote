import { linkPreviewSchema, type LinkPreview, type WorkspaceId } from '@moodynote/shared-types';
import { useCallback, useState } from 'react';
import { apiRequest } from '../../lib/api-client';

export type LinkPreviewState = {
  error: unknown;
  fetchPreview: (workspaceId: WorkspaceId, url: string) => Promise<LinkPreview | null>;
};

export const useLinkPreview = (): LinkPreviewState => {
  const [error, setError] = useState<unknown>(null);

  const fetchPreview = useCallback(
    async (workspaceId: WorkspaceId, url: string): Promise<LinkPreview | null> => {
      try {
        const preview = await apiRequest('/links/preview', {
          method: 'POST',
          body: { workspaceId, url },
          schema: linkPreviewSchema,
        });
        setError(null);
        return preview;
      } catch (cause: unknown) {
        setError(cause);
        return null;
      }
    },
    [],
  );

  return { error, fetchPreview };
};

export const isFetchableUrl = (value: string): boolean => {
  try {
    const url = new URL(value.trim());
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
};
