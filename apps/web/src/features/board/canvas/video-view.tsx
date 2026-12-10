import type { AssetId } from '@moodynote/shared-types';
import { cn } from '@moodynote/ui';
import { useEffect, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useAssetSource, useAssetUrl } from './asset-url';
import type { CanvasElement } from './elements';
import { VIDEO_SIZE } from './sizing';
import { playerAddress, type UploadedVideo, type VideoCard } from './videos';

const PROVIDER_NAME = { youtube: 'YouTube', vimeo: 'Vimeo' } as const;

const CONVERSION_POLL_MS = 4000;

const stopCardDrag = (event: ReactPointerEvent) => event.stopPropagation();

const Glyph = ({ children }: { children: ReactNode }) => (
  <svg
    aria-hidden="true"
    className="size-4"
    fill="none"
    stroke="currentColor"
    strokeLinecap="round"
    strokeLinejoin="round"
    strokeWidth={1.5}
    viewBox="0 0 24 24"
  >
    {children}
  </svg>
);

const Player = ({ card }: { card: VideoCard }) => (
  <iframe
    allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
    allowFullScreen
    className="absolute inset-0 h-full w-full border-0"
    referrerPolicy="strict-origin-when-cross-origin"
    src={playerAddress(card)}
    title={card.title ?? PROVIDER_NAME[card.provider]}
  />
);

export const VideoBody = ({
  card,
  element,
  rendition,
  fetching,
  onEnlarge,
}: {
  card: VideoCard;
  element: CanvasElement;
  rendition: number | null;
  fetching: boolean;
  onEnlarge: () => void;
}) => {
  const { t } = useTranslation();
  const [playing, setPlaying] = useState(false);
  const cover = useAssetUrl(card.thumbnailAssetId, rendition);
  const scale = Math.min(element.width / VIDEO_SIZE.width, element.height / VIDEO_SIZE.height);

  return (
    <div className="relative shrink-0 grow basis-auto select-none">
      <div
        className="absolute left-0 top-0 flex origin-top-left flex-col"
        style={{
          width: element.width / scale,
          height: element.height / scale,
          transform: `scale(${scale})`,
        }}
      >
        <div
          className={cn(
            'relative aspect-video w-full shrink-0 overflow-hidden bg-surface-muted',
            fetching && card.thumbnailAssetId === null && 'animate-pulse',
          )}
        >
          {playing ? (
            <Player card={card} />
          ) : (
            <>
              {cover.url !== null && !cover.failed && (
                <img
                  alt=""
                  className="absolute inset-0 h-full w-full object-cover"
                  draggable={false}
                  onError={cover.onError}
                  src={cover.url}
                />
              )}
              <button
                aria-label={t('video.play')}
                className="absolute left-1/2 top-1/2 flex size-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white transition-transform hover:scale-105"
                onClick={() => setPlaying(true)}
                onPointerDown={stopCardDrag}
                type="button"
              >
                <svg
                  aria-hidden="true"
                  className="ml-1 size-6"
                  fill="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path d="M7 4.5v15l12.5-7.5z" />
                </svg>
              </button>
            </>
          )}
        </div>
        <div className="flex min-h-0 grow items-center gap-2 px-3">
          <span className="min-w-0 flex-1 truncate text-sm text-foreground">
            {card.title ?? PROVIDER_NAME[card.provider]}
          </span>
          <button
            aria-label={t('video.enlarge')}
            className="flex size-7 shrink-0 items-center justify-center rounded-item text-foreground-muted hover:bg-surface-muted hover:text-foreground"
            onClick={onEnlarge}
            onPointerDown={stopCardDrag}
            type="button"
          >
            <Glyph>
              <path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" />
            </Glyph>
          </button>
        </div>
      </div>
    </div>
  );
};

export const VideoOverlay = ({
  card,
  uploaded,
  onClose,
}: {
  card: VideoCard | null;
  uploaded: UploadedVideo | null;
  onClose: () => void;
}) => {
  const assetSource = useAssetSource();
  const { t } = useTranslation();

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // Caught in the capture phase so the board never takes this Escape as clearing the selection.
      event.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  return (
    <div
      aria-label={
        card?.title ?? uploaded?.title ?? (card === null ? '' : PROVIDER_NAME[card.provider])
      }
      className="fixed inset-0 z-[var(--z-chrome)] flex animate-panel-in items-center justify-center bg-black/70 p-6"
      data-video-overlay
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      role="dialog"
    >
      <div className="relative aspect-video w-[min(90vw,calc((100vh-6rem)*16/9))] overflow-hidden rounded-panel bg-black shadow-floating">
        {card !== null && <Player card={card} />}
        {uploaded?.assetId != null && (
          <video
            autoPlay
            className="absolute inset-0 h-full w-full"
            controls
            playsInline
            src={`${assetSource.base}/${uploaded.assetId}`}
          />
        )}
      </div>
      <button
        aria-label={t('video.close')}
        className="absolute right-6 top-6 flex size-10 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80"
        onClick={onClose}
        type="button"
      >
        <Glyph>
          <path d="M6 6l12 12M18 6 6 18" />
        </Glyph>
      </button>
    </div>
  );
};

const useVideoStatus = (assetId: AssetId | null) => {
  const assetSource = useAssetSource();
  return useQuery({
    queryKey: ['asset', assetSource.base, assetId],
    enabled: assetId !== null,
    queryFn: ({ signal }) =>
      assetId === null
        ? Promise.reject(new Error('No asset yet'))
        : assetSource.fetchAsset(assetId, signal),
    select: (asset) => asset.metadata.video?.status ?? 'ready',
    refetchInterval: (query) =>
      query.state.data?.metadata.video?.status === 'converting' ? CONVERSION_POLL_MS : false,
  });
};

export const UploadedVideoBody = ({
  video,
  element,
  rendition,
  onEnlarge,
}: {
  video: UploadedVideo;
  element: CanvasElement;
  rendition: number | null;
  onEnlarge: () => void;
}) => {
  const assetSource = useAssetSource();
  const { t } = useTranslation();
  const [playing, setPlaying] = useState(false);
  const status = useVideoStatus(video.assetId);
  const ready = video.assetId !== null && status.data === 'ready';
  const cover = useAssetUrl(ready ? video.assetId : null, rendition);
  const scale = Math.min(element.width / VIDEO_SIZE.width, element.height / VIDEO_SIZE.height);
  const waiting = video.assetId === null || status.data === 'converting';

  return (
    <div className="relative shrink-0 grow basis-auto select-none">
      <div
        className="absolute left-0 top-0 flex origin-top-left flex-col"
        style={{
          width: element.width / scale,
          height: element.height / scale,
          transform: `scale(${scale})`,
        }}
      >
        <div
          className={cn(
            'relative flex aspect-video w-full shrink-0 items-center justify-center overflow-hidden bg-surface-muted',
            waiting && 'animate-pulse',
          )}
          data-video-status={video.assetId === null ? 'uploading' : (status.data ?? 'converting')}
        >
          {playing && ready ? (
            <video
              autoPlay
              className="absolute inset-0 h-full w-full bg-black"
              controls
              muted
              onPointerDown={stopCardDrag}
              playsInline
              src={`${assetSource.base}/${video.assetId ?? ''}`}
            />
          ) : ready ? (
            <>
              {cover.url !== null && !cover.failed && (
                <img
                  alt=""
                  className="absolute inset-0 h-full w-full object-cover"
                  draggable={false}
                  onError={cover.onError}
                  src={cover.url}
                />
              )}
              <button
                aria-label={t('video.play')}
                className="absolute left-1/2 top-1/2 flex size-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/55 text-white transition-transform hover:scale-105"
                onClick={() => setPlaying(true)}
                onPointerDown={stopCardDrag}
                type="button"
              >
                <svg
                  aria-hidden="true"
                  className="ml-1 size-6"
                  fill="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path d="M7 4.5v15l12.5-7.5z" />
                </svg>
              </button>
            </>
          ) : (
            <span className="text-sm text-foreground-muted">
              {status.data === 'failed'
                ? t('video.failed')
                : video.assetId === null
                  ? t('video.uploading')
                  : t('video.converting')}
            </span>
          )}
        </div>
        <div className="flex min-h-0 grow items-center gap-2 px-3">
          <span className="min-w-0 flex-1 truncate text-sm text-foreground">
            {video.title ?? t('elementType.video')}
          </span>
          {ready && (
            <button
              aria-label={t('video.enlarge')}
              className="flex size-7 shrink-0 items-center justify-center rounded-item text-foreground-muted hover:bg-surface-muted hover:text-foreground"
              onClick={onEnlarge}
              onPointerDown={stopCardDrag}
              type="button"
            >
              <Glyph>
                <path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7" />
              </Glyph>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
