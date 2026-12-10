import { FORMER_MEMBER_NAME, type CommentBody } from '@moodynote/shared-types';
import { fileNameOf } from './account-export.service';
import { anonymiseMentions } from './account.repository';

const ID = '01a03f32-0000-7000-8000-0000000000f1';

describe("a file's name in the download", () => {
  it('is the name it was uploaded with', () => {
    expect(fileNameOf({ id: ID, mimeType: 'image/jpeg', originalFilename: 'Moodboard.JPEG' })).toBe(
      'Moodboard.JPEG',
    );
    expect(
      fileNameOf({ id: ID, mimeType: 'application/octet-stream', originalFilename: 'notes.key' }),
    ).toBe('notes.key');
  });

  it('ends as what is stored: a converted video is an MP4, a picture without an ending gets one', () => {
    expect(fileNameOf({ id: ID, mimeType: 'video/mp4', originalFilename: 'clip.mov' })).toBe(
      'clip.mp4',
    );
    expect(fileNameOf({ id: ID, mimeType: 'image/png', originalFilename: 'favicon' })).toBe(
      'favicon.png',
    );
  });

  it('is the id when there was no name', () => {
    expect(fileNameOf({ id: ID, mimeType: 'image/webp', originalFilename: null })).toBe(
      `${ID}.webp`,
    );
  });
});

describe('a comment that mentions someone who left', () => {
  it('names them as what they are now, and no one else', () => {
    const body: CommentBody = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Ask ' },
            {
              type: 'mention',
              attrs: { id: ID, label: 'Ada Lovelace', mentionSuggestionChar: '@' },
            },
            {
              type: 'mention',
              attrs: {
                id: '01a03f32-0000-7000-8000-0000000000f2',
                label: 'Grace',
                mentionSuggestionChar: '@',
              },
            },
          ],
        },
      ],
    };

    const labels = anonymiseMentions(body, ID).content[0]?.content?.map((node) =>
      node.type === 'mention' ? node.attrs.label : node.text,
    );
    expect(labels).toEqual(['Ask ', FORMER_MEMBER_NAME, 'Grace']);
  });
});
