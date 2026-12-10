import type { BoardId, UserId, WorkspaceId } from '@moodynote/shared-types';
import { JwtService } from '@nestjs/jwt';
import { RealtimeNotifier } from './realtime-notifier';

const SECRET = 'a-test-secret';
const ANNA = '22222222-2222-4222-8222-222222222222' as UserId;
const WORKSPACE = '44444444-4444-4444-8444-444444444444' as WorkspaceId;
const BOARD = '11111111-1111-4111-8111-111111111111' as BoardId;

const notifier = () =>
  new RealtimeNotifier({
    JWT_SECRET: SECRET,
    REALTIME_INTERNAL_URL: 'http://realtime:3001/',
  } as never);

describe('RealtimeNotifier', () => {
  const realFetch = global.fetch;
  afterEach(() => {
    global.fetch = realFetch;
  });

  it('tells the realtime service whose access changed, as the API', async () => {
    const send = jest.fn().mockResolvedValue(new Response(JSON.stringify({ reset: 1 })));
    global.fetch = send;

    await notifier().accessChanged([ANNA]);

    const [url, init] = send.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://realtime:3001/internal/access-changed');
    expect(init.method).toBe('POST');
    expect(JSON.parse(init.body as string)).toEqual({ userIds: [ANNA] });

    const { authorization = '' } = init.headers as { authorization?: string };
    const bearer = authorization.replace('Bearer ', '');
    expect(
      new JwtService({}).verify(bearer, { secret: SECRET, audience: 'service', subject: 'api' }),
    ).toMatchObject({ sub: 'api' });
  });

  it('never fails the change it is reporting, whatever the realtime service does', async () => {
    global.fetch = jest.fn().mockRejectedValue(new Error('getaddrinfo ENOTFOUND realtime'));
    await expect(notifier().accessChanged([ANNA])).resolves.toBeUndefined();

    global.fetch = jest.fn().mockResolvedValue(new Response(null, { status: 503 }));
    await expect(notifier().accessChanged([ANNA])).resolves.toBeUndefined();
  });

  it('tells the realtime service which workspace and which boards changed', async () => {
    const send = jest.fn().mockResolvedValue(new Response(JSON.stringify({ told: 2 })));
    global.fetch = send;

    await notifier().boardsChanged(WORKSPACE, [BOARD]);

    const [url, init] = send.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('http://realtime:3001/internal/boards-changed');
    expect(JSON.parse(init.body as string)).toEqual({ workspaceId: WORKSPACE, boardIds: [BOARD] });

    global.fetch = jest.fn().mockRejectedValue(new Error('getaddrinfo ENOTFOUND realtime'));
    await expect(notifier().boardsChanged(WORKSPACE, [BOARD])).resolves.toBeUndefined();
  });

  it('says nothing about nobody, and splits a crowd into calls the service reads', async () => {
    const send = jest.fn().mockResolvedValue(new Response(null));
    global.fetch = send;

    await notifier().accessChanged([]);
    expect(send).not.toHaveBeenCalled();

    await notifier().accessChanged(Array.from({ length: 10_001 }, () => ANNA));
    expect(send).toHaveBeenCalledTimes(2);
  });
});
