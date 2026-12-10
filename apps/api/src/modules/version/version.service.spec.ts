import { createBoardDoc, createElement } from '@moodynote/board-doc';
import {
  DEFAULT_HISTORY_SETTINGS,
  type BoardId,
  type BoardVersionId,
  type HistorySettings,
  type UserId,
} from '@moodynote/shared-types';
import * as Y from 'yjs';
import type { NewVersion, VersionListing } from './version.repository';
import { historyClock, VersionKeeper, VersionService, type VersionActor } from './version.service';

const BOARD = '11111111-1111-4111-8111-111111111111' as BoardId;
const OTHER_BOARD = '11111111-1111-4111-8111-111111111112' as BoardId;
const ADA = '22222222-2222-4222-8222-222222222222' as UserId;
const BEA = '22222222-2222-4222-8222-222222222223' as UserId;
const VERSION = '01a03f32-0000-7000-8000-0000000000d1' as BoardVersionId;

const stateOf = (boardId: BoardId, noteCount: number): Uint8Array => {
  const doc = createBoardDoc(boardId);
  for (let index = 0; index < noteCount; index += 1) {
    createElement(doc, {
      type: 'note',
      x: index * 10,
      y: 0,
      width: 220,
      height: 160,
      data: { variant: 'sticky', color: '#f6e7a1' },
      text: `note ${String(index)}`,
    });
  }
  return Y.encodeStateAsUpdate(doc);
};

const actor = (id: UserId, overrides: Partial<VersionActor> = {}): VersionActor => ({
  id,
  role: 'editor',
  globalRole: 'member',
  ...overrides,
});

const setUp = (
  dueBoards: { boardId: string; state: Uint8Array }[] = [],
  keeping: { manual: boolean; createdBy: string | null } | null = null,
  history: HistorySettings = DEFAULT_HISTORY_SETTINGS,
  previousState: Uint8Array | null = null,
) => {
  const rested: [string, number][] = [];
  const inserted: NewVersion[] = [];
  const pruned: [Date, Date][] = [];
  const asked: [Date, Date][] = [];
  const named: [string, UserId | null][] = [];
  const deleted: string[] = [];
  const repository = {
    tryRunExclusively: async (runRound: () => Promise<void>) => {
      await runRound();
      return true;
    },
    insert: (version: NewVersion) => {
      inserted.push(version);
      return Promise.resolve(VERSION);
    },
    findListing: (): Promise<VersionListing> =>
      Promise.resolve({
        id: VERSION,
        label: inserted.at(-1)?.label ?? null,
        manual: true,
        elementCount: inserted.at(-1)?.elementCount ?? 0,
        createdAt: new Date('2026-11-23T20:00:00Z'),
        createdById: ADA,
        createdByName: 'Ada',
      }),
    findKeeping: () => Promise.resolve(keeping),
    name: (_board: BoardId, _id: BoardVersionId, label: string, keeper: UserId | null) => {
      named.push([label, keeper]);
      return Promise.resolve();
    },
    deleteManual: (_board: BoardId, id: BoardVersionId) => {
      deleted.push(id);
      return Promise.resolve(keeping !== null);
    },
    findState: () => Promise.resolve(null),
    latestState: () => Promise.resolve(previousState),
    findDueBoards: (restedBefore: Date, busySince: Date) => {
      asked.push([restedBefore, busySince]);
      return Promise.resolve(dueBoards);
    },
    prune: (keptAfter: Date, thinnedBefore: Date) => {
      pruned.push([keptAfter, thinnedBefore]);
      return Promise.resolve();
    },
  };
  return {
    service: new VersionService(repository as never),
    keeper: new VersionKeeper(
      repository as never,
      { NODE_ENV: 'test' } as never,
      {
        getSettings: () => Promise.resolve({ history }),
      } as never,
      {
        boardRested: async (boardId: string, countChanges: () => Promise<number>) => {
          rested.push([boardId, await countChanges()]);
        },
      } as never,
    ),
    rested,
    inserted,
    pruned,
    asked,
    named,
    deleted,
  };
};

describe('VersionService', () => {
  it('saves the state a screen holds, counted, under the name given and who gave it', async () => {
    const { service, inserted } = setUp();

    const saved = await service.save(BOARD, stateOf(BOARD, 3), 'Before the review', ADA);

    expect(inserted).toEqual([
      expect.objectContaining({
        boardId: BOARD,
        label: 'Before the review',
        manual: true,
        elementCount: 3,
        createdBy: ADA,
      }),
    ]);
    expect(saved).toMatchObject({
      id: VERSION,
      label: 'Before the review',
      manual: true,
      elementCount: 3,
      createdBy: { id: ADA, name: 'Ada' },
    });
  });

  it('refuses what is not a state of this board', async () => {
    const { service, inserted } = setUp();

    await expect(service.save(BOARD, stateOf(OTHER_BOARD, 1), null, ADA)).rejects.toThrow(
      'Not a state of this board',
    );
    await expect(service.save(BOARD, new Uint8Array([1, 2, 3]), null, ADA)).rejects.toThrow();
    expect(inserted).toEqual([]);
  });

  it('answers that a version is gone when it is not there to read, name or delete', async () => {
    const { service } = setUp();

    await expect(service.state(BOARD, VERSION)).rejects.toMatchObject({
      code: 'VERSION_NOT_FOUND',
    });
    await expect(service.rename(BOARD, actor(ADA), VERSION, 'A name')).rejects.toMatchObject({
      code: 'VERSION_NOT_FOUND',
    });
    await expect(service.remove(BOARD, actor(ADA), VERSION)).rejects.toMatchObject({
      code: 'VERSION_NOT_FOUND',
    });
  });

  it('keeps a version taken by itself for whoever names it', async () => {
    const { service, named } = setUp([], { manual: false, createdBy: null });

    await service.rename(BOARD, actor(BEA), VERSION, 'The good one');

    expect(named).toEqual([['The good one', BEA]]);
  });

  it('lets a version taken by itself go only by itself', async () => {
    const { service, deleted } = setUp([], { manual: false, createdBy: null });

    await expect(
      service.remove(BOARD, actor(ADA, { role: 'owner' }), VERSION),
    ).rejects.toMatchObject({ code: 'VERSION_NOT_FOUND' });
    expect(deleted).toEqual([]);
  });

  it("leaves a version kept by hand to its keeper, renamed or deleted, and not another editor's", async () => {
    const { service, named, deleted } = setUp([], { manual: true, createdBy: ADA });

    await expect(service.rename(BOARD, actor(BEA), VERSION, 'Mine now')).rejects.toMatchObject({
      code: 'VERSION_KEEPER_ONLY',
    });
    await expect(service.remove(BOARD, actor(BEA), VERSION)).rejects.toMatchObject({
      code: 'VERSION_KEEPER_ONLY',
    });
    expect(named).toEqual([]);
    expect(deleted).toEqual([]);

    await service.rename(BOARD, actor(ADA), VERSION, 'Renamed');
    await service.remove(BOARD, actor(ADA), VERSION);
    expect(named).toEqual([['Renamed', null]]);
    expect(deleted).toEqual([VERSION]);
  });

  it.each<[string, Partial<VersionActor>]>([
    ['an owner of the workspace', { role: 'owner' }],
    ['a SuperAdmin', { globalRole: 'super_admin' }],
    ['an Owner of the instance', { globalRole: 'owner' }],
  ])("lets %s rename and delete anyone's version", async (_who, overrides) => {
    const { service, named, deleted } = setUp([], { manual: true, createdBy: ADA });

    await service.rename(BOARD, actor(BEA, overrides), VERSION, 'Overseen');
    await service.remove(BOARD, actor(BEA, overrides), VERSION);

    expect(named).toEqual([['Overseen', null]]);
    expect(deleted).toEqual([VERSION]);
  });

  it('leaves a version whose keeper has gone to someone who oversees the workspace', async () => {
    const { service } = setUp([], { manual: true, createdBy: null });

    await expect(service.remove(BOARD, actor(BEA), VERSION)).rejects.toMatchObject({
      code: 'VERSION_KEEPER_ONLY',
    });
  });
});

describe('VersionKeeper', () => {
  it('takes a version of each board due one by itself, and thins out the old ones', async () => {
    const { keeper, inserted, pruned, asked } = setUp([
      { boardId: BOARD, state: stateOf(BOARD, 2) },
      { boardId: OTHER_BOARD, state: new Uint8Array([9, 9]) },
    ]);
    const now = new Date('2026-11-23T20:00:00Z');

    await keeper.round(now);

    expect(inserted).toEqual([
      expect.objectContaining({ boardId: BOARD, manual: false, elementCount: 2, createdBy: null }),
    ]);
    expect(asked).toEqual([
      [new Date(now.getTime() - 5 * 60_000), new Date(now.getTime() - 30 * 60_000)],
    ]);
    expect(pruned).toEqual([
      [new Date(now.getTime() - 30 * 86_400_000), new Date(now.getTime() - 86_400_000)],
    ]);
  });

  it("tells a rested board's webhooks how many cards changed since its last version", async () => {
    const { keeper, rested } = setUp(
      [{ boardId: BOARD, state: stateOf(BOARD, 3) }],
      null,
      DEFAULT_HISTORY_SETTINGS,
      stateOf(BOARD, 1),
    );

    await keeper.round(new Date('2026-11-23T20:00:00Z'));

    // The earlier note is a different element: three added and one removed.
    expect(rested).toEqual([[BOARD, 4]]);
  });

  it('keeps time as the instance sets it, and no daily versions when it says none', async () => {
    const { keeper, pruned, asked } = setUp([], null, {
      restMinutes: 10,
      busyMinutes: 120,
      keepAllHours: 48,
      keepDailyDays: 0,
    });
    const now = new Date('2026-11-23T20:00:00Z');

    await keeper.round(now);

    expect(asked).toEqual([
      [new Date(now.getTime() - 10 * 60_000), new Date(now.getTime() - 120 * 60_000)],
    ]);
    expect(pruned).toEqual([
      [new Date(now.getTime() - 2 * 86_400_000), new Date(now.getTime() - 2 * 86_400_000)],
    ]);
  });
});

describe('historyClock', () => {
  it('never keeps the daily versions for less time than all of them', () => {
    expect(
      historyClock({ restMinutes: 1, busyMinutes: 5, keepAllHours: 168, keepDailyDays: 3 }),
    ).toEqual({
      rest: 60_000,
      busy: 5 * 60_000,
      keepAll: 7 * 86_400_000,
      keepDaily: 7 * 86_400_000,
    });
  });
});
