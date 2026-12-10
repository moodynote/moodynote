import type { AssetId, BoardId, ShareLinkId, UserId } from '@moodynote/shared-types';
import {
  AssetNotFoundError,
  RateLimitedError,
  ShareLinkNotFoundError,
  ShareLinkNotRevocableError,
  ShareLinkPasswordError,
  TokenInvalidError,
} from '../../common/errors/app-error';
import { RateLimitService } from '../../common/rate-limit/rate-limit.service';
import type { ShareLinkListing } from './share.repository';
import { ShareService, type ShareActor } from './share.service';

const BOARD = '00000000-0000-4000-8000-0000000000b1' as BoardId;
const OTHER_BOARD = '00000000-0000-4000-8000-0000000000b2' as BoardId;
const MAKER = '00000000-0000-4000-8000-0000000000a1' as UserId;
const SOMEONE = '00000000-0000-4000-8000-0000000000a2' as UserId;
const PICTURE = '00000000-0000-4000-8000-0000000000c1' as AssetId;
const TOKEN = 'x'.repeat(43);

const editor = (id: UserId): ShareActor => ({ id, role: 'editor', globalRole: 'member' });

const createInMemoryRedis = () => {
  const values = new Map<string, number>();
  return {
    set: (key: string, value: string | number, _ex: string, _seconds: number, mode?: string) =>
      Promise.resolve(
        mode === 'NX' && values.has(key) ? null : (values.set(key, Number(value)), 'OK'),
      ),
    incr: (key: string) => {
      const next = (values.get(key) ?? 0) + 1;
      values.set(key, next);
      return Promise.resolve(next);
    },
    get: (key: string) => Promise.resolve(values.has(key) ? String(values.get(key)) : null),
    ttl: () => Promise.resolve(900),
    del: (key: string) => Promise.resolve(values.delete(key) ? 1 : 0),
  };
};

const setUp = ({ password = null as string | null } = {}) => {
  const rows = new Map<string, ShareLinkListing>();
  const revoked: string[] = [];
  const links = {
    insert: (row: {
      id: string;
      token: string;
      passwordHash: string | null;
      expiresAt: Date | null;
      createdBy: string;
      boardId: string;
    }) => {
      rows.set(row.id, {
        ...row,
        token: TOKEN,
        revokedAt: null,
        createdAt: new Date('2026-11-29T10:00:00Z'),
        creatorName: 'Ada',
        boardTitle: 'Forest',
        workspaceId: 'w',
      });
      return Promise.resolve();
    },
    findLiveById: (id: string) => Promise.resolve(rows.get(id) ?? null),
    findLiveByToken: (token: string) =>
      Promise.resolve([...rows.values()].find((row) => row.token === token) ?? null),
    listLive: () => Promise.resolve([...rows.values()]),
    revoke: (id: string) => {
      revoked.push(id);
      return Promise.resolve(true);
    },
    showsAsset: (_board: BoardId, asset: AssetId) => Promise.resolve(asset === PICTURE),
  };
  const passwords = {
    hash: (plain: string) => Promise.resolve(`hashed:${plain}`),
    verify: (stored: string, plain: string) => Promise.resolve(stored === `hashed:${plain}`),
  };
  const signed: string[] = [];
  const tokens = {
    signShareToken: ({ link }: { link: string }) => {
      signed.push(link);
      return `session:${link}`;
    },
    verifyShareToken: (session: string) => {
      if (!session.startsWith('session:')) throw new TokenInvalidError();
      return { link: session.slice('session:'.length) };
    },
  };
  const boards = {
    findById: (id: BoardId) => Promise.resolve(id === BOARD ? { id } : null),
    findDocument: () => Promise.resolve({ state: new Uint8Array([1, 2, 3]) }),
  };
  const assets = { content: (id: AssetId) => Promise.resolve({ id }) };
  const service = new ShareService(
    links as never,
    passwords as never,
    tokens as never,
    new RateLimitService(createInMemoryRedis() as never),
    boards as never,
    assets as never,
    { info: (id: AssetId) => Promise.resolve({ id }) } as never,
    { record: () => Promise.resolve() } as never,
  );
  const made = service.create(BOARD, editor(MAKER), { password, expiresAt: null });
  return { service, made, revoked, signed };
};

describe('a link', () => {
  it('is made with its password hashed, and only for a board that is there', async () => {
    const { service, made } = setUp({ password: 'opensesame' });

    await expect(made).resolves.toMatchObject({
      boardId: BOARD,
      hasPassword: true,
      expiresAt: null,
      createdBy: { id: MAKER, name: 'Ada' },
      revocable: true,
    });
    await expect(
      service.create(OTHER_BOARD, editor(MAKER), { password: null, expiresAt: null }),
    ).rejects.toThrow();
  });

  it('is revoked by whoever made it, an owner or an administrator, and by no other editor', async () => {
    const { service, made, revoked } = setUp();
    const { id } = await made;

    await expect(service.revoke(BOARD, id, editor(SOMEONE))).rejects.toBeInstanceOf(
      ShareLinkNotRevocableError,
    );
    await expect(
      service.revoke(OTHER_BOARD, id, { id: SOMEONE, role: 'owner', globalRole: 'member' }),
    ).rejects.toBeInstanceOf(ShareLinkNotFoundError);
    await service.revoke(BOARD, id, { id: SOMEONE, role: 'owner', globalRole: 'member' });
    await service.revoke(BOARD, id, { id: SOMEONE, role: 'editor', globalRole: 'super_admin' });
    await service.revoke(BOARD, id, editor(MAKER));
    expect(revoked).toEqual([id, id, id]);
  });

  it('says whether it asks for a password, and nothing for a token it never was', async () => {
    const { service, made } = setUp({ password: 'opensesame' });
    await made;

    await expect(service.gate(TOKEN)).resolves.toEqual({ needsPassword: true });
    await expect(service.gate('y'.repeat(43))).rejects.toBeInstanceOf(ShareLinkNotFoundError);
  });
});

describe('opening a link', () => {
  it('needs the right password, and gives a cookie for this link alone', async () => {
    const { service, made, signed } = setUp({ password: 'opensesame' });
    const { id } = await made;

    await expect(service.open(TOKEN, null)).rejects.toBeInstanceOf(ShareLinkPasswordError);
    await expect(service.open(TOKEN, 'wrong')).rejects.toBeInstanceOf(ShareLinkPasswordError);
    await expect(service.open(TOKEN, 'opensesame')).resolves.toBe(`session:${id}`);
    expect(signed).toEqual([id]);
  });

  it('waits after too many wrong passwords, wherever they come from', async () => {
    const { service, made } = setUp({ password: 'opensesame' });
    await made;

    for (let tried = 0; tried < 10; tried += 1) {
      await service.open(TOKEN, 'wrong').catch(() => undefined);
    }
    await expect(service.open(TOKEN, 'opensesame')).rejects.toBeInstanceOf(RateLimitedError);
  });
});

describe('an opened link', () => {
  it('reads its board and the pictures the board shows, and nothing else', async () => {
    const { service, made } = setUp();
    const { id } = await made;
    const session = `session:${id}`;

    await expect(service.board(TOKEN, session)).resolves.toEqual({
      boardId: BOARD,
      title: 'Forest',
    });
    await expect(service.document(TOKEN, session)).resolves.toEqual(new Uint8Array([1, 2, 3]));
    await expect(service.asset(TOKEN, session, PICTURE, undefined, undefined)).resolves.toEqual({
      id: PICTURE,
    });
    await expect(
      service.asset(
        TOKEN,
        session,
        '00000000-0000-4000-8000-0000000000c9' as AssetId,
        undefined,
        undefined,
      ),
    ).rejects.toBeInstanceOf(AssetNotFoundError);
  });

  it('refuses no cookie, and a cookie of another link', async () => {
    const { service, made } = setUp();
    await made;

    await expect(service.board(TOKEN, undefined)).rejects.toBeInstanceOf(TokenInvalidError);
    await expect(
      service.board(TOKEN, `session:${'00000000-0000-4000-8000-0000000000d1' as ShareLinkId}`),
    ).rejects.toBeInstanceOf(TokenInvalidError);
  });
});
