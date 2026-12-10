import type { UserId } from '@moodynote/shared-types';
import type { Request, Response } from 'express';
import { setRequestUser, withRequestContext } from '../../common/request-context';
import type { AuditListing } from './audit.repository';
import { AuditKeeper, AuditService } from './audit.service';

const ADA = '00000000-0000-4000-8000-0000000000a1' as UserId;
const SMOKE_WORKSPACE = '00000000-0000-4000-8000-0000000000b1';
const BOARD = '00000000-0000-4000-8000-0000000000c1';
const INVITE = '00000000-0000-4000-8000-0000000000d1';
const SHARE = '00000000-0000-4000-8000-0000000000e1';

const runAsRequest = (ip: string, user: UserId | null, work: () => Promise<void>): Promise<void> =>
  new Promise((resolve, reject) => {
    withRequestContext({ ip } as Request, {} as Response, () => {
      if (user !== null) setRequestUser(user);
      work().then(resolve, reject);
    });
  });

const listing = (minute: number, id: string): AuditListing => ({
  id,
  action: 'auth.signed_in',
  actorId: ADA,
  actorName: 'Ada',
  targetType: 'user',
  targetId: ADA,
  metadata: {},
  ipAddress: '10.0.0.1',
  createdAt: new Date(Date.UTC(2026, 10, 29, 12, minute)),
});

describe('AuditService', () => {
  it('records who the request says is acting, and from where', async () => {
    const inserted: unknown[] = [];
    const service = new AuditService({
      insert: (row: unknown) => {
        inserted.push(row);
        return Promise.resolve();
      },
    } as never);

    await runAsRequest('203.0.113.7', ADA, () =>
      service.record('invite.revoked', { targetType: 'invite', targetId: 'i-1' }),
    );
    await runAsRequest('203.0.113.8', null, () =>
      service.record('auth.sign_in_refused', { actorId: null, metadata: { email: 'x@y.z' } }),
    );

    expect(inserted).toEqual([
      expect.objectContaining({
        action: 'invite.revoked',
        actorId: ADA,
        targetType: 'invite',
        targetId: 'i-1',
        ipAddress: '203.0.113.7',
      }),
      expect.objectContaining({
        action: 'auth.sign_in_refused',
        actorId: null,
        metadata: { email: 'x@y.z' },
        ipAddress: '203.0.113.8',
      }),
    ]);
  });

  it('never fails what was being done when the event cannot be written', async () => {
    const service = new AuditService({
      insert: () => Promise.reject(new Error('the database is gone')),
    } as never);

    await expect(service.record('group.deleted')).resolves.toBeUndefined();
  });

  it('pages newest first, each page starting after the last event of the one before', async () => {
    const asked: unknown[] = [];
    const rows = Array.from({ length: 51 }, (_, index) =>
      listing(59 - index, `e-${String(index)}`),
    );
    const service = new AuditService({
      page: (_filter: unknown, before: unknown, limit: number) => {
        asked.push(before);
        return Promise.resolve(rows.slice(0, limit));
      },
      names: () => Promise.resolve({}),
    } as never);

    const first = await service.page({});
    expect(first.events).toHaveLength(50);
    expect(first.next).toBe(`${rows[49]!.createdAt.toISOString()}_e-49`);

    await service.page({ before: first.next ?? undefined });
    expect(asked[1]).toEqual({ at: rows[49]!.createdAt, id: 'e-49' });
  });

  it('asks what the ids of a page are called, each once, and only what can be an id', async () => {
    const asked: unknown[] = [];
    const rows: AuditListing[] = [
      {
        ...listing(3, 'e-3'),
        action: 'workspace.member_added',
        targetType: 'workspace',
        targetId: SMOKE_WORKSPACE,
        metadata: { userId: ADA, role: 'editor' },
      },
      {
        ...listing(2, 'e-2'),
        action: 'invite.accepted',
        metadata: { inviteId: INVITE, globalRole: 'member', workspaceId: SMOKE_WORKSPACE },
      },
      {
        ...listing(1, 'e-1'),
        action: 'share.created',
        targetType: 'share',
        targetId: SHARE,
        metadata: { boardId: BOARD, password: false, expiresAt: null },
      },
      { ...listing(0, 'e-0'), action: 'group.deleted', targetType: 'group', targetId: 'g-1' },
    ];
    const service = new AuditService({
      page: () => Promise.resolve(rows),
      names: (ids: unknown) => {
        asked.push(ids);
        return Promise.resolve({ [SMOKE_WORKSPACE]: 'Smoke', [ADA]: 'Ada' });
      },
    } as never);

    const page = await service.page({});

    expect(asked).toEqual([
      { user: [ADA], workspace: [SMOKE_WORKSPACE], group: [], board: [BOARD], invite: [INVITE] },
    ]);
    expect(page.names).toEqual({ [SMOKE_WORKSPACE]: 'Smoke', [ADA]: 'Ada' });
  });
});

describe('AuditKeeper', () => {
  it('lets go of what is older than the instance keeps', async () => {
    const pruned: Date[] = [];
    const keeper = new AuditKeeper(
      {
        prune: (before: Date) => {
          pruned.push(before);
          return Promise.resolve();
        },
      } as never,
      { getSettings: () => Promise.resolve({ auditRetentionDays: 30 }) } as never,
      { NODE_ENV: 'test' } as never,
    );
    const now = new Date('2026-11-29T12:00:00Z');

    await keeper.round(now);

    expect(pruned).toEqual([new Date('2026-10-30T12:00:00Z')]);
  });
});
