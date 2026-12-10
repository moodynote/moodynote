import { createBoardDoc, project } from '@moodynote/board-doc';
import type { AssetId, BoardId } from '@moodynote/shared-types';
import { describe, expect, it } from 'vitest';
import { readElements } from './elements';
import { sizingPolicy, VIDEO_SIZE } from './sizing';
import { addVideoEmbed, attachEmbed, parseVideoUrl, playerAddress, videoCard } from './videos';

const BOARD = '11111111-1111-4111-8111-111111111111' as BoardId;
const COVER = '22222222-2222-4222-8222-222222222222' as AssetId;

describe('parseVideoUrl', () => {
  it('knows a YouTube video in every form it is shared in', () => {
    for (const address of [
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s',
      'https://youtu.be/dQw4w9WgXcQ',
      'https://m.youtube.com/watch?v=dQw4w9WgXcQ',
      'https://www.youtube.com/shorts/dQw4w9WgXcQ',
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
    ]) {
      expect(parseVideoUrl(address)).toEqual({
        provider: 'youtube',
        videoId: 'dQw4w9WgXcQ',
        url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      });
    }
  });

  it('knows a Vimeo video by its number', () => {
    for (const address of [
      'https://vimeo.com/76979871',
      'https://vimeo.com/channels/staffpicks/76979871',
      'https://player.vimeo.com/video/76979871',
    ]) {
      expect(parseVideoUrl(address)).toMatchObject({ provider: 'vimeo', videoId: '76979871' });
    }
  });

  it('leaves every other page to the link card', () => {
    expect(parseVideoUrl('https://www.youtube.com/@channel')).toBeNull();
    expect(parseVideoUrl('https://vimeo.com/about')).toBeNull();
    expect(parseVideoUrl('https://example.com/watch?v=dQw4w9WgXcQ')).toBeNull();
    expect(parseVideoUrl('not an address')).toBeNull();
  });

  it('plays through the players that set no tracking cookies', () => {
    const youtube = parseVideoUrl('https://youtu.be/dQw4w9WgXcQ');
    if (youtube === null) throw new Error('not read');
    expect(playerAddress(youtube)).toMatch(/^https:\/\/www\.youtube-nocookie\.com\/embed\//);
  });
});

describe('a video card', () => {
  it('is placed as a cover still to come, filled in, and projects its title', () => {
    const doc = createBoardDoc(BOARD);
    const embed = parseVideoUrl('https://vimeo.com/76979871');
    if (embed === null) throw new Error('not read');
    const id = addVideoEmbed(doc, { x: 0, y: 0 }, embed);
    expect(project(doc).rejected).toEqual([]);

    attachEmbed(doc, id, { title: 'The Mountain', thumbnailAssetId: COVER });
    const [video] = readElements(doc);
    if (video === undefined) throw new Error('nothing placed');
    expect(videoCard(video)).toMatchObject({ title: 'The Mountain', thumbnailAssetId: COVER });
    expect(project(doc).elements[0]).toMatchObject({ searchText: 'The Mountain' });
  });

  it('scales as one piece', () => {
    expect(sizingPolicy('video', null)).toMatchObject({
      kind: 'aspect',
      ratio: VIDEO_SIZE.width / VIDEO_SIZE.height,
    });
  });
});
