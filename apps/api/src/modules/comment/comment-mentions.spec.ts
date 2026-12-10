import { commentTextOf, type BoardId, type CommentBody } from '@moodynote/shared-types';
import { CommentMentions } from './comment-mentions';

const BOARD = '01a03f32-0000-7000-8000-000000000001' as BoardId;
const WORKSPACE = '01a03f32-0000-7000-8000-0000000000f1';
const ADA = '01a03f32-0000-7000-8000-0000000000a1';
const STRANGER = '01a03f32-0000-7000-8000-0000000000a2';
const MOODS = '01a03f32-0000-7000-8000-0000000000b1';
const ELSEWHERE = '01a03f32-0000-7000-8000-0000000000b2';

const mention = (char: '@' | '#', id: string, label: string) => ({
  type: 'mention' as const,
  attrs: { id, label, mentionSuggestionChar: char },
});

const saying = (...nodes: CommentBody['content'][number]['content'] & object): CommentBody => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: nodes }],
});

const setUp = (workspaceId: string | null = WORKSPACE) => {
  const reads = { people: 0, boards: 0 };
  const mentions = new CommentMentions(
    { findWorkspaceIdOfBoard: () => Promise.resolve(workspaceId) } as never,
    {
      listAccess: () => {
        reads.people += 1;
        // One row per access path: Ada is a member directly and through a group.
        return Promise.resolve([
          { userId: ADA, displayName: 'Ada Lovelace' },
          { userId: ADA, displayName: 'Ada Lovelace' },
        ]);
      },
    } as never,
    {
      listByWorkspace: () => {
        reads.boards += 1;
        return Promise.resolve([{ id: MOODS, title: 'Moodboard' }]);
      },
    } as never,
  );
  return { mentions, reads };
};

describe('CommentMentions', () => {
  it('keeps someone with access and a board of the workspace, under their names of now', async () => {
    const { mentions } = setUp();

    const settled = await mentions.settle(
      BOARD,
      saying(
        mention('@', ADA, 'Ada'),
        { type: 'text', text: ' see ' },
        mention('#', MOODS, 'Moods'),
      ),
    );

    expect(commentTextOf(settled)).toBe('@Ada Lovelace see #Moodboard');
    expect(settled.content[0]?.content?.filter((node) => node.type === 'mention')).toHaveLength(2);
  });

  it('turns a mention of nobody here back into its words', async () => {
    const { mentions } = setUp();

    const settled = await mentions.settle(
      BOARD,
      saying(
        mention('@', STRANGER, 'Eve'),
        { type: 'text', text: ' on ' },
        mention('#', ELSEWHERE, 'Theirs'),
      ),
    );

    expect(settled.content[0]?.content).toEqual([{ type: 'text', text: '@Eve on #Theirs' }]);
  });

  it('reads nothing for a comment without mentions, and only the list it needs', async () => {
    const plain = setUp();
    await plain.mentions.settle(BOARD, saying({ type: 'text', text: 'Too dark?' }));
    expect(plain.reads).toEqual({ people: 0, boards: 0 });

    const people = setUp();
    await people.mentions.settle(BOARD, saying(mention('@', ADA, 'Ada')));
    expect(people.reads).toEqual({ people: 1, boards: 0 });
  });

  it('keeps no mention on a board that is gone', async () => {
    const { mentions } = setUp(null);

    const settled = await mentions.settle(BOARD, saying(mention('@', ADA, 'Ada')));

    expect(settled.content[0]?.content).toEqual([{ type: 'text', text: '@Ada' }]);
  });
});
