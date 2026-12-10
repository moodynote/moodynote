import { describe, expect, it } from 'vitest';
import {
  COMMENT_MAX_LENGTH,
  commentBodyOf,
  commentBodySchema,
  commentCreateSchema,
  commentTextOf,
  mentionNamesQuerySchema,
  mentionsOf,
  settleMentions,
  type CommentBody,
} from './comment.js';

const ADA = '01a03f32-0000-7000-8000-0000000000a1';
const MOODS = '01a03f32-0000-7000-8000-0000000000b1';

const askAdaAboutMoods = (): CommentBody => ({
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Ask ' },
        { type: 'mention', attrs: { id: ADA, label: 'Ada', mentionSuggestionChar: '@' } },
        { type: 'text', text: ' about ' },
        { type: 'mention', attrs: { id: MOODS, label: 'Moods', mentionSuggestionChar: '#' } },
      ],
    },
  ],
});

describe('a comment body', () => {
  it('holds typed words one line to a paragraph, and gives them back as they were', () => {
    const body = commentBodyOf('Too dark?\n\nTry the second one');

    expect(body.content).toHaveLength(3);
    expect(body.content[1]).toEqual({ type: 'paragraph' });
    expect(commentTextOf(body)).toBe('Too dark?\n\nTry the second one');
    expect(commentBodySchema.parse(body)).toEqual(body);
  });

  it('leaves out blank lines at either end, and reads Windows line ends as lines', () => {
    expect(commentTextOf(commentBodyOf('\n\n  \nHello\r\nthere\n\n'))).toBe('Hello\nthere');
  });

  it('refuses a comment that says nothing', () => {
    expect(commentBodySchema.safeParse(commentBodyOf('   ')).success).toBe(false);
    expect(commentBodySchema.safeParse({ type: 'doc', content: [] }).success).toBe(false);
  });

  it('refuses a comment longer than the limit', () => {
    const long = commentBodyOf('a'.repeat(COMMENT_MAX_LENGTH + 1));
    expect(commentBodySchema.safeParse(long).success).toBe(false);
    expect(commentBodySchema.safeParse(commentBodyOf('a'.repeat(COMMENT_MAX_LENGTH))).success).toBe(
      true,
    );
  });

  it('refuses a node it does not know, and drops what it does not read', () => {
    const heading = { type: 'doc', content: [{ type: 'heading', content: [] }] };
    expect(commentBodySchema.safeParse(heading).success).toBe(false);

    const marked = {
      type: 'doc',
      content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'hi', marks: [{ type: 'x' }] }] },
      ],
    };
    expect(commentBodySchema.parse(marked)).toEqual(commentBodyOf('hi'));
  });

  it('starts a thread unless it names one', () => {
    const created = commentCreateSchema.parse({
      elementId: '01a03f32-e0e6-7ef4-81e4-92e38995f2ba',
      body: commentBodyOf('First'),
    });
    expect(created.parentCommentId).toBeNull();
  });
});

describe('mentions in a comment', () => {
  it('are kept, read as their character and name, and listed in order', () => {
    const body = commentBodySchema.parse(askAdaAboutMoods());

    expect(commentTextOf(body)).toBe('Ask @Ada about #Moods');
    expect(mentionsOf(body).map((mention) => mention.attrs.id)).toEqual([ADA, MOODS]);
  });

  it('refuse a mention that points at no id, or starts with another character', () => {
    const bodyWithMention = (attrs: object) => ({
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'mention', attrs }] }],
    });

    expect(
      commentBodySchema.safeParse(
        bodyWithMention({ id: 'ada', label: 'Ada', mentionSuggestionChar: '@' }),
      ).success,
    ).toBe(false);
    expect(
      commentBodySchema.safeParse(
        bodyWithMention({ id: ADA, label: 'Ada', mentionSuggestionChar: '!' }),
      ).success,
    ).toBe(false);
  });

  it('take the name they have now, and become their own words when nothing answers', () => {
    const settled = settleMentions(askAdaAboutMoods(), (char, id) =>
      char === '@' && id === ADA ? 'Ada Lovelace' : null,
    );

    expect(settled.content[0]?.content).toEqual([
      { type: 'text', text: 'Ask ' },
      { type: 'mention', attrs: { id: ADA, label: 'Ada Lovelace', mentionSuggestionChar: '@' } },
      { type: 'text', text: ' about #Moods' },
    ]);
  });
});

describe('the last names a reader asks for', () => {
  it('reads comma-separated ids, nothing when none are sent, and refuses what is not an id', () => {
    expect(mentionNamesQuerySchema.parse({ people: `${ADA},${MOODS}` })).toEqual({
      people: [ADA, MOODS],
      places: [],
    });
    expect(mentionNamesQuerySchema.parse({})).toEqual({ people: [], places: [] });
    expect(mentionNamesQuerySchema.safeParse({ places: 'nope' }).success).toBe(false);
    expect(
      mentionNamesQuerySchema.safeParse({
        people: Array.from({ length: 101 }, () => ADA).join(','),
      }).success,
    ).toBe(false);
  });
});
