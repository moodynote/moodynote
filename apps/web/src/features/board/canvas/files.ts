import { asDataMap, createElement, ELEMENT_FIELD } from '@moodynote/board-doc';
import type { AssetId, ElementId } from '@moodynote/shared-types';
import type * as Y from 'yjs';
import { setElementData, type CanvasElement } from './elements';
import type { Point } from './geometry';
import { FILE_SIZE } from './sizing';

export type FileCard = {
  assetId: AssetId | null;
  filename: string;
  sizeBytes: number;
  mimeType: string;
};

export type FileFamily =
  | 'pdf'
  | 'document'
  | 'sheet'
  | 'slides'
  | 'archive'
  | 'audio'
  | 'video'
  | 'model'
  | 'graphics'
  | 'image'
  | 'code'
  | 'other';

const FAMILIES: Record<Exclude<FileFamily, 'pdf' | 'other'>, readonly string[]> = {
  document: ['doc', 'docx', 'odt', 'rtf', 'txt', 'md', 'pages'],
  sheet: ['xls', 'xlsx', 'ods', 'csv', 'tsv', 'numbers'],
  slides: ['ppt', 'pptx', 'odp', 'key'],
  archive: ['zip', 'rar', '7z', 'tar', 'gz', 'tgz', 'bz2', 'xz', 'unitypackage'],
  audio: ['mp3', 'wav', 'ogg', 'flac', 'aac', 'm4a', 'aiff'],
  video: ['mp4', 'mov', 'webm', 'mkv', 'avi', 'm4v'],
  model: ['blend', 'fbx', 'obj', 'glb', 'gltf', 'stl', 'usd', 'usdz', 'max', 'ma', 'mb', 'dae'],
  graphics: [
    'psd',
    'psb',
    'kra',
    'xcf',
    'ai',
    'eps',
    'svg',
    'afdesign',
    'afphoto',
    'clip',
    'procreate',
  ],
  image: [
    'png',
    'jpg',
    'jpeg',
    'gif',
    'webp',
    'avif',
    'bmp',
    'tif',
    'tiff',
    'exr',
    'hdr',
    'tga',
    'ico',
  ],
  code: [
    'js',
    'ts',
    'json',
    'html',
    'css',
    'py',
    'cs',
    'cpp',
    'c',
    'h',
    'gd',
    'lua',
    'shader',
    'hlsl',
    'glsl',
    'yaml',
    'yml',
    'xml',
  ],
};

export const extensionOf = (filename: string): string => {
  const dotIndex = filename.lastIndexOf('.');
  return dotIndex <= 0 || dotIndex === filename.length - 1
    ? ''
    : filename.slice(dotIndex + 1).toLowerCase();
};

export const fileFamily = (filename: string, mimeType: string): FileFamily => {
  const extension = extensionOf(filename);
  if (extension === 'pdf' || mimeType === 'application/pdf') return 'pdf';
  for (const [family, extensions] of Object.entries(FAMILIES)) {
    if (extensions.includes(extension)) return family as FileFamily;
  }
  if (mimeType.startsWith('audio/')) return 'audio';
  if (mimeType.startsWith('video/')) return 'video';
  if (mimeType.startsWith('image/')) return 'image';
  if (mimeType.startsWith('text/')) return 'document';
  return 'other';
};

export const formatSize = (bytes: number): string => {
  const units = ['B', 'KB', 'MB', 'GB'] as const;
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  const shown = unitIndex === 0 || value >= 10 ? Math.round(value).toString() : value.toFixed(1);
  return `${shown} ${units[unitIndex] ?? 'B'}`;
};

// The assetId stays null until the upload finishes.
export const addFile = (
  doc: Y.Doc,
  position: Point,
  file: { filename: string; sizeBytes: number; mimeType: string },
): ElementId =>
  createElement(doc, {
    type: 'file',
    x: Math.round(position.x),
    y: Math.round(position.y),
    width: FILE_SIZE.width,
    height: FILE_SIZE.height,
    data: { assetId: null, ...file },
  });

// The upload origin keeps this change out of the undo history.
export const attachFile = (doc: Y.Doc, id: ElementId, assetId: AssetId): void => {
  setElementData(doc, id, { assetId }, 'upload');
};

export const fileCard = (element: CanvasElement): FileCard | null => {
  if (element.type !== 'file') return null;
  const data = asDataMap(element.node.get(ELEMENT_FIELD.data));
  const filename = data?.get('filename');
  if (typeof filename !== 'string' || filename === '') return null;

  const assetId = data?.get('assetId');
  const sizeBytes = data?.get('sizeBytes');
  const mimeType = data?.get('mimeType');
  return {
    assetId: typeof assetId === 'string' ? (assetId as AssetId) : null,
    filename,
    sizeBytes: typeof sizeBytes === 'number' ? sizeBytes : 0,
    mimeType: typeof mimeType === 'string' ? mimeType : '',
  };
};

export const fileAddress = (card: FileCard & { assetId: AssetId }, base = '/api/assets'): string =>
  `${base}/${card.assetId}?${new URLSearchParams({ name: card.filename }).toString()}`;

export const openFile = (card: FileCard, base?: string): void => {
  if (card.assetId === null) return;
  const address = fileAddress({ ...card, assetId: card.assetId }, base);
  if (fileFamily(card.filename, card.mimeType) === 'pdf') {
    window.open(address, '_blank', 'noopener,noreferrer');
    return;
  }
  const link = document.createElement('a');
  link.href = address;
  link.download = card.filename;
  link.rel = 'noopener';
  link.click();
};
