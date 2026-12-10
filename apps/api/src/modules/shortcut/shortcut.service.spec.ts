import type { BoardId, UserId } from '@moodynote/shared-types';
import { pathOf } from '../board/board-path';
import type { ShortcutRow } from './shortcut.repository';
import { ShortcutService } from './shortcut.service';

const ADA = '01a03f32-0000-7000-8000-0000000000a1' as UserId;
const SHARED_WORKSPACE = '01a03f32-0000-7000-8000-0000000000f1';
const OTHER_WORKSPACE = '01a03f32-0000-7000-8000-0000000000f2';
const BOARD = '01a03f32-0000-7000-8000-000000000001' as BoardId;
const ROOT = '01a03f32-0000-7000-8000-000000000002';
const STUDIO = '01a03f32-0000-7000-8000-000000000003';
const TYPE = '01a03f32-0000-7000-8000-000000000004';

const ABOVE = new Map([
  [ROOT, { id: ROOT, title: 'Art', parentBoardId: null }],
  [STUDIO, { id: STUDIO, title: 'Studio', parentBoardId: ROOT }],
  [TYPE, { id: TYPE, title: 'Type', parentBoardId: STUDIO }],
]);

const row = (overrides: Partial<ShortcutRow> = {}): ShortcutRow => ({
  boardId: BOARD,
  title: 'Moodboard',
  icon: null,
  iconColor: null,
  parentBoardId: STUDIO,
  thumbnailVersion: 3,
  workspaceId: SHARED_WORKSPACE,
  workspaceName: 'Art',
  openedAt: new Date('2026-11-23T09:00:00Z'),
  ...overrides,
});

const setUp = () => {
  const asked: string[][] = [];
  const climbed: (string | null)[][] = [];
  const shortcuts = {
    favoriteBoards: (_user: UserId, reachable: readonly string[]) => {
      asked.push([...reachable]);
      return Promise.resolve([row({ openedAt: null })]);
    },
    favoriteWorkspaceIds: () => Promise.resolve([SHARED_WORKSPACE]),
    recentBoards: () =>
      Promise.resolve([row(), row({ parentBoardId: null, title: 'Art', thumbnailVersion: null })]),
    findAncestorBoards: (parents: readonly (string | null)[]) => {
      climbed.push([...parents]);
      return Promise.resolve(ABOVE);
    },
  };
  const workspaces = {
    listReachableBy: () => Promise.resolve([{ id: SHARED_WORKSPACE }]),
    listAll: () => Promise.resolve([{ id: SHARED_WORKSPACE }, { id: OTHER_WORKSPACE }]),
  };
  return {
    service: new ShortcutService(shortcuts as never, workspaces as never),
    asked,
    climbed,
  };
};

describe('ShortcutService', () => {
  it('answers only inside the workspaces the person reaches', async () => {
    const { service, asked } = setUp();

    await service.list(ADA, 'member');
    await service.list(ADA, 'super_admin');

    expect(asked).toEqual([[SHARED_WORKSPACE], [SHARED_WORKSPACE, OTHER_WORKSPACE]]);
  });

  it('names the workspace canvas as the root, and says when each was opened', async () => {
    const { service } = setUp();

    const shortcuts = await service.list(ADA, 'member');

    expect(shortcuts.favoriteWorkspaceIds).toEqual([SHARED_WORKSPACE]);
    expect(shortcuts.favoriteBoards[0]).toMatchObject({ isRoot: false, openedAt: null });
    expect(shortcuts.recentBoards.map((board) => [board.title, board.isRoot])).toEqual([
      ['Moodboard', false],
      ['Art', true],
    ]);
    expect(shortcuts.recentBoards[0]?.openedAt).toBe('2026-11-23T09:00:00.000Z');
  });

  it('says where each board is and which picture it has, asking once for all of them', async () => {
    const { service, climbed } = setUp();

    const shortcuts = await service.list(ADA, 'member');

    expect(climbed).toEqual([[STUDIO, STUDIO, null]]);
    expect(shortcuts.recentBoards[0]).toMatchObject({ path: ['Studio'], thumbnailVersion: 3 });
    expect(shortcuts.recentBoards[1]).toMatchObject({ path: [], thumbnailVersion: null });
  });
});

describe('the path of a board', () => {
  it('is the boards above it, the nearest last, and never the workspace canvas', () => {
    expect(pathOf(row({ parentBoardId: null }), ABOVE)).toEqual([]);
    expect(pathOf(row({ parentBoardId: ROOT }), ABOVE)).toEqual([]);
    expect(pathOf(row({ parentBoardId: TYPE }), ABOVE)).toEqual(['Studio', 'Type']);
  });

  it('stops where the boards above were not found, and at a board met twice', () => {
    expect(pathOf(row({ parentBoardId: BOARD }), ABOVE)).toEqual([]);
    const cyclicAbove = new Map([
      [STUDIO, { id: STUDIO, title: 'Studio', parentBoardId: TYPE }],
      [TYPE, { id: TYPE, title: 'Type', parentBoardId: STUDIO }],
    ]);
    expect(pathOf(row({ parentBoardId: TYPE }), cyclicAbove)).toEqual(['Studio', 'Type']);
  });
});
