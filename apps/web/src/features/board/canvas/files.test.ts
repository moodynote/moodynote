import { createBoardDoc, project } from '@moodynote/board-doc';
import type { AssetId, BoardId } from '@moodynote/shared-types';
import { describe, expect, it } from 'vitest';
import { readElements } from './elements';
import {
  addFile,
  attachFile,
  extensionOf,
  fileAddress,
  fileCard,
  fileFamily,
  formatSize,
} from './files';
import { sizingPolicy } from './sizing';

const BOARD = '11111111-1111-4111-8111-111111111111' as BoardId;
const ASSET = '22222222-2222-4222-8222-222222222222' as AssetId;

describe('a file card', () => {
  it('is placed before its bytes, filled in after, and projects both times', () => {
    const doc = createBoardDoc(BOARD);
    const id = addFile(
      doc,
      { x: 0, y: 0 },
      {
        filename: 'Level 3 brief.pdf',
        sizeBytes: 2_400_000,
        mimeType: 'application/pdf',
      },
    );

    const [placed] = readElements(doc);
    if (placed === undefined) throw new Error('nothing placed');
    expect(fileCard(placed)).toMatchObject({ assetId: null, filename: 'Level 3 brief.pdf' });
    expect(project(doc).rejected).toEqual([]);

    attachFile(doc, id, ASSET);
    const [filled] = readElements(doc);
    if (filled === undefined) throw new Error('nothing placed');
    const card = fileCard(filled);
    expect(card?.assetId).toBe(ASSET);
    expect(project(doc).elements[0]).toMatchObject({ searchText: 'Level 3 brief.pdf' });
    const assetId = card?.assetId ?? null;
    if (card === null || assetId === null) throw new Error('no asset');
    expect(fileAddress({ ...card, assetId })).toBe(`/api/assets/${ASSET}?name=Level+3+brief.pdf`);
  });

  it('scales as one piece, never below half its size', () => {
    expect(sizingPolicy('file', null)).toMatchObject({ kind: 'aspect', floor: { width: 100 } });
  });
});

describe('what a file is', () => {
  it('goes by the name first and the declared type after', () => {
    expect(fileFamily('brief.PDF', '')).toBe('pdf');
    expect(fileFamily('hero.psd', 'image/vnd.adobe.photoshop')).toBe('graphics');
    expect(fileFamily('ship.blend', 'application/octet-stream')).toBe('model');
    expect(fileFamily('theme', 'audio/mpeg')).toBe('audio');
    expect(fileFamily('kit.unitypackage', '')).toBe('archive');
    expect(fileFamily('notes', '')).toBe('other');
  });

  it('has an extension only after a dot that is not the first or last character', () => {
    expect(extensionOf('archive.tar.gz')).toBe('gz');
    expect(extensionOf('.gitignore')).toBe('');
    expect(extensionOf('README')).toBe('');
    expect(extensionOf('odd.')).toBe('');
  });
});

describe('formatSize', () => {
  it('writes sizes as a file manager does', () => {
    expect(formatSize(512)).toBe('512 B');
    expect(formatSize(2048)).toBe('2.0 KB');
    expect(formatSize(2_400_000)).toBe('2.3 MB');
    expect(formatSize(52_428_800)).toBe('50 MB');
  });
});
