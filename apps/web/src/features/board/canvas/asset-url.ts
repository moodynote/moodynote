import { assetSchema, type Asset, type AssetId } from '@moodynote/shared-types';
import { apiRequest } from '../../../lib/api-client';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { refreshSession } from '../../auth/refresh';

export type AssetSource = {
  base: string;
  fetchAsset: (id: AssetId, signal: AbortSignal) => Promise<Asset>;
};

export const AssetSourceContext = createContext<AssetSource>({
  base: '/api/assets',
  fetchAsset: (id, signal) => apiRequest(`/assets/${id}/info`, { schema: assetSchema, signal }),
});

export const useAssetSource = (): AssetSource => useContext(AssetSourceContext);

const addressOf = (base: string, id: AssetId, width: number | null, attempt: number): string => {
  const query = new URLSearchParams();
  if (width !== null) query.set('w', String(width));
  // React does not reload an img whose src is unchanged, so a retry changes the query.
  if (attempt > 0) query.set('retry', String(attempt));

  const search = query.toString();
  return `${base}/${id}${search === '' ? '' : `?${search}`}`;
};

const renditionRank = (width: number | null): number => width ?? Number.POSITIVE_INFINITY;

type ShownRendition = { id: AssetId | null; width: number | null; attempt: number };

export type AssetUrlState = {
  url: string | null;
  failed: boolean;
  onError: () => void;
};

export const useAssetUrl = (id: AssetId | null, width: number | null): AssetUrlState => {
  const { base } = useAssetSource();
  const [shown, setShown] = useState<ShownRendition>({ id, width, attempt: 0 });
  const [failed, setFailed] = useState(false);
  const hasRetried = useRef(false);

  // Derived during render so the frame that changes asset already draws the new one.
  const current: ShownRendition = shown.id === id ? shown : { id, width, attempt: 0 };

  useEffect(() => {
    setShown((previous) => {
      if (previous.id !== id) return { id, width, attempt: 0 };
      return renditionRank(width) <= renditionRank(previous.width)
        ? previous
        : { id, width, attempt: 0 };
    });
    hasRetried.current = false;
    setFailed(false);
  }, [id, width]);

  const onError = useCallback(() => {
    if (hasRetried.current) {
      setFailed(true);
      return;
    }
    hasRetried.current = true;

    void refreshSession().then((token) => {
      if (token === null) setFailed(true);
      else setShown((previous) => ({ ...previous, attempt: previous.attempt + 1 }));
    });
  }, []);

  return {
    url: current.id === null ? null : addressOf(base, current.id, current.width, current.attempt),
    failed,
    onError,
  };
};
