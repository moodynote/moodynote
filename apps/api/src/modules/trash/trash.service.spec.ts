import { storageKeysOf, TrashService } from './trash.service';

const ADA = '01a03f32-0000-7000-8000-0000000000a1';
const WORKSPACE = '01a03f32-0000-7000-8000-0000000000f1';
const ROOT = '01a03f32-0000-7000-8000-000000000002';
const STUDIO = '01a03f32-0000-7000-8000-000000000003';
const DELETED_AT = new Date('2026-12-01T10:00:00.000Z');

const board = (overrides: Record<string, unknown> = {}) => ({
  id: '01a03f32-0000-7000-8000-000000000001',
  title: 'Moodboard',
  icon: null,
  iconColor: null,
  parentBoardId: STUDIO,
  thumbnailVersion: 3,
  deletedById: ADA,
  deletedByName: 'Ada',
  deletedAt: DELETED_AT,
  boardCount: 2,
  ...overrides,
});

const trashOf = (rows: { boards?: unknown[]; workspaces?: unknown[] }) => {
  const climbed: (string | null)[][] = [];
  const repository = {
    trashedBoards: () => Promise.resolve(rows.boards ?? []),
    trashedWorkspaces: () => Promise.resolve(rows.workspaces ?? []),
    findAncestorBoards: (parents: readonly (string | null)[]) => {
      climbed.push([...parents]);
      return Promise.resolve(
        new Map([
          [ROOT, { id: ROOT, title: 'Art', parentBoardId: null }],
          [STUDIO, { id: STUDIO, title: 'Studio', parentBoardId: ROOT }],
        ]),
      );
    },
  };
  const instance = { getSettings: () => Promise.resolve({ retentionGracePeriodDays: 30 }) };
  return {
    service: new TrashService(
      repository as never,
      instance as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    ),
    climbed,
  };
};

describe('a board in the trash', () => {
  it('says who deleted it, where it was, which picture it has and when it goes', async () => {
    const { service, climbed } = trashOf({
      boards: [board(), board({ parentBoardId: ROOT, thumbnailVersion: null })],
    });

    const [insideStudio, onTheCanvas] = await service.boards(WORKSPACE as never);

    expect(climbed).toEqual([[STUDIO, ROOT]]);
    expect(insideStudio).toMatchObject({
      path: ['Studio'],
      thumbnailVersion: 3,
      boardCount: 2,
      deletedBy: { id: ADA, name: 'Ada' },
      deletedAt: '2026-12-01T10:00:00.000Z',
      goesAt: '2026-12-31T10:00:00.000Z',
    });
    expect(onTheCanvas).toMatchObject({ path: [], thumbnailVersion: null });
  });

  it('names nobody where the row does not, or the account is gone', async () => {
    const { service } = trashOf({
      boards: [board({ deletedById: null, deletedByName: null }), board({ deletedByName: null })],
    });

    const listed = await service.boards(WORKSPACE as never);

    expect(listed.map((each) => each.deletedBy)).toEqual([null, null]);
  });
});

describe('a workspace in the trash', () => {
  it('says who deleted it', async () => {
    const { service } = trashOf({
      workspaces: [
        {
          id: WORKSPACE,
          name: 'Art',
          deletedById: ADA,
          deletedByName: 'Ada',
          deletedAt: DELETED_AT,
          boardCount: 4,
        },
      ],
    });

    expect(await service.workspacesInTrash()).toEqual([
      {
        id: WORKSPACE,
        name: 'Art',
        boardCount: 4,
        deletedBy: { id: ADA, name: 'Ada' },
        deletedAt: '2026-12-01T10:00:00.000Z',
        goesAt: '2026-12-31T10:00:00.000Z',
      },
    ]);
  });
});

describe('what a file left in storage', () => {
  it('is the original and each of its renditions', () => {
    expect(
      storageKeysOf({
        storageKey: 'assets/w/abc',
        metadata: {
          variants: [
            { width: 320, sizeBytes: 10 },
            { width: 1024, sizeBytes: 20 },
          ],
        },
      } as never),
    ).toEqual(['assets/w/abc', 'assets/w/abc.w320.webp', 'assets/w/abc.w1024.webp']);
  });

  it('is, for a video, both the original and the MP4, with the cover renditions of each', () => {
    const keys = storageKeysOf({
      storageKey: 'assets/w/clip.mp4',
      metadata: { video: { status: 'ready', durationSeconds: 3 }, variants: [{ width: 320 }] },
    } as never);
    expect(keys).toEqual(
      expect.arrayContaining([
        'assets/w/clip.mp4',
        'assets/w/clip.original',
        'assets/w/clip.mp4.w320.webp',
        'assets/w/clip.original.w320.webp',
      ]),
    );
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('is only the original for a file with no renditions', () => {
    expect(storageKeysOf({ storageKey: 'assets/w/doc', metadata: {} })).toEqual(['assets/w/doc']);
  });
});
