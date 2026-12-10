import { asDataMap, createElement, ELEMENT_FIELD } from '@moodynote/board-doc';
import type { AssetId, ElementId } from '@moodynote/shared-types';
import type * as Y from 'yjs';
import { setElementData, type CanvasElement } from './elements';
import type { Point } from './geometry';
import { VIDEO_SIZE } from './sizing';

export type VideoProvider = 'youtube' | 'vimeo';

export type VideoEmbed = { provider: VideoProvider; videoId: string; url: string };

export type VideoCard = VideoEmbed & { title: string | null; thumbnailAssetId: AssetId | null };

const YOUTUBE_ID = /^[\w-]{6,20}$/;
const VIMEO_ID = /^\d{4,15}$/;

export const parseVideoUrl = (value: string): VideoEmbed | null => {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const host = url.hostname.toLowerCase().replace(/^(www|m)\./, '');
  const parts = url.pathname.split('/').filter((part) => part !== '');

  const toYoutubeEmbed = (id: string | null | undefined): VideoEmbed | null =>
    id != null && YOUTUBE_ID.test(id)
      ? { provider: 'youtube', videoId: id, url: `https://www.youtube.com/watch?v=${id}` }
      : null;

  if (host === 'youtu.be') return toYoutubeEmbed(parts[0]);
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (parts[0] === 'watch') return toYoutubeEmbed(url.searchParams.get('v'));
    if (parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live')
      return toYoutubeEmbed(parts[1]);
    return null;
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const id = [...parts].reverse().find((part) => VIMEO_ID.test(part));
    return id === undefined
      ? null
      : { provider: 'vimeo', videoId: id, url: `https://vimeo.com/${id}` };
  }
  return null;
};

export const playerAddress = ({ provider, videoId }: VideoEmbed): string =>
  provider === 'youtube'
    ? `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0`
    : `https://player.vimeo.com/video/${videoId}?autoplay=1&dnt=1`;

export const youtubeCover = (videoId: string): string =>
  `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

export const addVideoEmbed = (doc: Y.Doc, position: Point, embed: VideoEmbed): ElementId =>
  createElement(doc, {
    type: 'video',
    x: Math.round(position.x),
    y: Math.round(position.y),
    width: VIDEO_SIZE.width,
    height: VIDEO_SIZE.height,
    data: { source: 'embed', ...embed, title: null, thumbnailAssetId: null },
  });

export const attachEmbed = (
  doc: Y.Doc,
  id: ElementId,
  found: { title: string | null; thumbnailAssetId: AssetId | null },
): void => {
  setElementData(doc, id, found, 'upload');
};

export const videoCard = (element: CanvasElement): VideoCard | null => {
  if (element.type !== 'video') return null;
  const data = asDataMap(element.node.get(ELEMENT_FIELD.data));
  if (data?.get('source') !== 'embed') return null;
  const provider = data.get('provider');
  const videoId = data.get('videoId');
  const url = data.get('url');
  if ((provider !== 'youtube' && provider !== 'vimeo') || typeof videoId !== 'string') return null;
  const title = data.get('title');
  const cover = data.get('thumbnailAssetId');
  return {
    provider,
    videoId,
    url: typeof url === 'string' ? url : '',
    title: typeof title === 'string' ? title : null,
    thumbnailAssetId: typeof cover === 'string' ? (cover as AssetId) : null,
  };
};

// The assetId is null while the upload is in flight.
export type UploadedVideo = { assetId: AssetId | null; title: string | null };

const VIDEO_EXTENSIONS = /\.(mp4|m4v|mov|webm|mkv|avi|wmv|mpg|mpeg|ogv)$/i;

export const isVideoFile = (file: File): boolean =>
  file.type.startsWith('video/') || (file.type === '' && VIDEO_EXTENSIONS.test(file.name));

export const addVideoUpload = (doc: Y.Doc, position: Point, title: string): ElementId =>
  createElement(doc, {
    type: 'video',
    x: Math.round(position.x),
    y: Math.round(position.y),
    width: VIDEO_SIZE.width,
    height: VIDEO_SIZE.height,
    data: { source: 'upload', assetId: null, durationSeconds: null, title: title.slice(0, 255) },
  });

export const attachVideoUpload = (doc: Y.Doc, id: ElementId, assetId: AssetId): void => {
  setElementData(doc, id, { assetId }, 'upload');
};

export const uploadedVideo = (element: CanvasElement): UploadedVideo | null => {
  if (element.type !== 'video') return null;
  const data = asDataMap(element.node.get(ELEMENT_FIELD.data));
  if (data?.get('source') !== 'upload') return null;
  const assetId = data.get('assetId');
  const title = data.get('title');
  return {
    assetId: typeof assetId === 'string' ? (assetId as AssetId) : null,
    title: typeof title === 'string' ? title : null,
  };
};
