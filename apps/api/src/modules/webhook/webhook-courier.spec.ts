import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { sealSecret } from '../../common/crypto/secret-box';
import type { WebhookRow } from '../../database/schema';
import { WebhookCourier } from './webhook-courier';
import { signatureOf, type WebhookNews } from './webhook-message';

const SECRET_KEY = 'a-secret-key-long-enough-to-mean-something';

let server: Server;
let origin: string;
let responseStatus = 204;
const received: { headers: IncomingHttpHeaders; body: string }[] = [];

beforeAll(async () => {
  server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      received.push({ headers: request.headers, body: Buffer.concat(chunks).toString('utf8') });
      response.writeHead(responseStatus, { 'content-type': 'text/plain' });
      response.end(responseStatus >= 300 ? 'Unknown Webhook' : '');
    });
  });
  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
});

afterAll(async () => {
  await new Promise<void>((closed) => server.close(() => closed()));
});

const fakeRedis = () => {
  const sortedSet = new Map<string, number>();
  const zadd = (_key: string, score: number, member: string) => {
    sortedSet.set(member, score);
    return Promise.resolve(1);
  };
  return {
    set: sortedSet,
    zadd,
    multi: () => {
      const queued: [number, string][] = [];
      const batch = {
        zadd: (_key: string, score: number, member: string) => {
          queued.push([score, member]);
          return batch;
        },
        exec: async () => {
          for (const [score, member] of queued) await zadd('', score, member);
          return [];
        },
      };
      return batch;
    },
    zrangebyscore: (_key: string, _min: string, max: number) =>
      Promise.resolve(
        [...sortedSet.entries()]
          .filter(([, score]) => score <= max)
          .sort((a, b) => a[1] - b[1])
          .map(([member]) => member),
      ),
    zrem: (_key: string, member: string) => Promise.resolve(sortedSet.delete(member) ? 1 : 0),
  };
};

const NEWS: WebhookNews = {
  event: 'board.updated',
  occurredAt: '2026-12-03T10:00:00.000Z',
  workspace: { id: 'ws-1', name: 'Studio' },
  board: { id: 'b-1', title: 'Moodboard' },
  changedCards: 2,
};

const setUp = (format: WebhookRow['format'] = 'json') => {
  const redis = fakeRedis();
  const row: WebhookRow = {
    id: 'w-1',
    workspaceId: 'ws-1',
    name: 'Automation',
    urlSealed: sealSecret(SECRET_KEY, `${origin}/hook`),
    host: '127.0.0.1',
    format,
    secretSealed: format === 'json' ? sealSecret(SECRET_KEY, 'signing-secret') : null,
    events: ['board.updated'],
    state: 'active',
    failures: 0,
    lastError: null,
    lastDeliveredAt: null,
    createdBy: null,
    createdAt: new Date(),
  };
  const calls: [string, ...unknown[]][] = [];
  const repository = {
    findById: () => Promise.resolve(row),
    markDelivered: (id: string) => {
      calls.push(['markDelivered', id]);
      return Promise.resolve();
    },
    markTryFailed: (id: string, error: string) => {
      calls.push(['markTryFailed', id, error]);
      return Promise.resolve();
    },
    markEventLost: (id: string, error: string) => {
      calls.push(['markEventLost', id, error]);
      return Promise.resolve();
    },
  };
  const courier = new WebhookCourier(
    repository as never,
    redis as never,
    {
      MOODYNOTE_SECRET_KEY: SECRET_KEY,
      PUBLIC_URL: 'https://notes.example',
      NODE_ENV: 'test',
    } as never,
  );
  courier.allow = () => true;
  return { courier, redis, row, calls };
};

beforeEach(() => {
  received.length = 0;
  responseStatus = 204;
});

describe('WebhookCourier', () => {
  it('sends a JSON event signed with the webhook secret, and counts it delivered', async () => {
    const { courier, calls } = setUp();

    await courier.enqueue(['w-1'], NEWS);
    await courier.round();

    expect(received).toHaveLength(1);
    const [arrived] = received;
    expect(JSON.parse(arrived?.body ?? '')).toMatchObject({
      event: 'board.updated',
      changedCards: 2,
    });
    expect(arrived?.headers['x-moodynote-event']).toBe('board.updated');
    expect(arrived?.headers['x-moodynote-signature']).toBe(
      signatureOf('signing-secret', Buffer.from(arrived?.body ?? '')),
    );
    expect(calls).toEqual([['markDelivered', 'w-1']]);
  });

  it('sends a Discord message with no signature', async () => {
    const { courier } = setUp('discord');

    await courier.enqueue(['w-1'], NEWS);
    await courier.round();

    expect(JSON.parse(received[0]?.body ?? '')).toMatchObject({
      content: expect.stringContaining('2 cards changed') as unknown,
    });
    expect(received[0]?.headers['x-moodynote-signature']).toBeUndefined();
  });

  it('tries a failed event again later, five times, then counts it lost', async () => {
    const { courier, redis, calls } = setUp();
    responseStatus = 404;
    let now = Date.now();

    await courier.enqueue(['w-1'], NEWS);
    await courier.round(now);
    expect(calls).toEqual([['markTryFailed', 'w-1', 'Answered 404: Unknown Webhook']]);

    await courier.round(now + 30_000);
    expect(received).toHaveLength(1);

    for (const minutes of [1, 3, 6, 10, 20]) {
      now += minutes * 60_000;
      await courier.round(now);
    }

    expect(received).toHaveLength(6);
    expect(calls.at(-1)).toEqual(['markEventLost', 'w-1', 'Answered 404: Unknown Webhook']);
    expect(redis.set.size).toBe(0);
  });

  it('drops what waits for a webhook paused since', async () => {
    const { courier, row, calls } = setUp();
    row.state = 'paused';

    await courier.enqueue(['w-1'], NEWS);
    await courier.round();

    expect(received).toHaveLength(0);
    expect(calls).toEqual([]);
  });

  it('refuses an address outside the public internet under the real policy', async () => {
    const { courier, row } = setUp();
    courier.allow = (address) => address !== '127.0.0.1';

    const outcome = await courier.send(row, NEWS, 'd-1');

    expect(outcome).toEqual({
      delivered: false,
      detail: '127.0.0.1 is not on the public internet',
    });
    expect(received).toHaveLength(0);
  });
});
