import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  fetchResource,
  OutboundFetchError,
  postResource,
  type FetchLimits,
} from './outbound-fetch';

let server: Server;
let origin: string;

let handler: (path: string) => {
  status?: number;
  headers?: Record<string, string>;
  body?: string;
};

beforeAll(async () => {
  server = createServer((request, response) => {
    const answer = handler(request.url ?? '/');
    response.writeHead(answer.status ?? 200, {
      'content-type': 'text/html; charset=utf-8',
      ...answer.headers,
    });
    response.end(answer.body ?? '');
  });

  await new Promise<void>((ready) => server.listen(0, '127.0.0.1', ready));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await new Promise<void>((closed) => server.close(() => closed()));
});

const LIMITS: FetchLimits = {
  maxBytes: 4096,
  timeoutMs: 2_000,
  maxRedirects: 3,
  onIncomplete: 'fail',
};

const allowAnyAddress = () => true;

const fetchFrom = (path: string, limits: FetchLimits = LIMITS) =>
  fetchResource(new URL(path, origin), 'text/html', limits, allowAnyAddress);

describe('fetchResource', () => {
  it('returns the body and the content type', async () => {
    handler = () => ({ body: '<title>Hello</title>' });

    const resource = await fetchFrom('/page');
    expect(resource.body.toString('utf8')).toBe('<title>Hello</title>');
    expect(resource.contentType).toBe('text/html; charset=utf-8');
    expect(resource.url.pathname).toBe('/page');
    expect(resource.isComplete).toBe(true);
  });

  it('follows a redirect and reports where it ended up', async () => {
    handler = (path) =>
      path === '/start' ? { status: 302, headers: { location: '/finish' } } : { body: 'arrived' };

    const resource = await fetchFrom('/start');
    expect(resource.body.toString('utf8')).toBe('arrived');
    expect(resource.url.pathname).toBe('/finish');
  });

  it('follows a relative redirect', async () => {
    handler = (path) =>
      path === '/a/b' ? { status: 301, headers: { location: 'c' } } : { body: 'relative' };

    expect((await fetchFrom('/a/b')).url.pathname).toBe('/a/c');
  });

  it('stops going round in circles', async () => {
    handler = () => ({ status: 302, headers: { location: '/loop' } });

    await expect(fetchFrom('/loop')).rejects.toThrow(OutboundFetchError);
  });

  it('refuses a body over the ceiling when it has to arrive whole', async () => {
    handler = () => ({ body: 'x'.repeat(10_000) });

    await expect(fetchFrom('/big', { ...LIMITS, maxBytes: 1000 })).rejects.toThrow(
      OutboundFetchError,
    );
  });

  it('keeps what arrived of a body that may be incomplete', async () => {
    handler = () => ({ body: `<title>Early</title>${'x'.repeat(10_000)}` });

    const resource = await fetchFrom('/big', {
      ...LIMITS,
      maxBytes: 1000,
      onIncomplete: 'keep',
    });

    expect(resource.body.length).toBeLessThanOrEqual(1000);
    expect(resource.body.toString('utf8')).toContain('<title>Early</title>');
    expect(resource.isComplete).toBe(false);
  });

  it('keeps what arrived when the connection drops partway', async () => {
    const droppingServer = createServer((_, response) => {
      response.writeHead(200, { 'content-type': 'text/html', 'content-length': '10000' });
      response.write('<title>Cut short</title>');
      setTimeout(() => response.socket?.destroy(), 20);
    });
    await new Promise<void>((ready) => droppingServer.listen(0, '127.0.0.1', ready));
    const url = `http://127.0.0.1:${(droppingServer.address() as AddressInfo).port}/`;

    const resource = await fetchResource(
      new URL(url),
      'text/html',
      { ...LIMITS, onIncomplete: 'keep' },
      allowAnyAddress,
    );
    expect(resource.body.toString('utf8')).toBe('<title>Cut short</title>');
    expect(resource.isComplete).toBe(false);

    await expect(
      fetchResource(new URL(url), 'text/html', LIMITS, allowAnyAddress),
    ).rejects.toThrow();

    await new Promise<void>((closed) => droppingServer.close(() => closed()));
  });

  it('gives up on a server that accepts the connection and then says nothing', async () => {
    handler = () => ({ body: 'never sent' });
    const stallingServer = createServer(() => {
      // Never answers.
    });
    await new Promise<void>((ready) => stallingServer.listen(0, '127.0.0.1', ready));
    const stallingOrigin = `http://127.0.0.1:${(stallingServer.address() as AddressInfo).port}/`;

    await expect(
      fetchResource(
        new URL(stallingOrigin),
        'text/html',
        { ...LIMITS, timeoutMs: 150 },
        allowAnyAddress,
      ),
    ).rejects.toThrow(OutboundFetchError);

    await new Promise<void>((closed) => stallingServer.close(() => closed()));
  });

  it('refuses an answer that is not a success', async () => {
    handler = () => ({ status: 404, body: 'gone' });

    await expect(fetchFrom('/missing')).rejects.toThrow(OutboundFetchError);
  });

  it('refuses a scheme it cannot fetch', async () => {
    await expect(
      fetchResource(new URL('file:///etc/passwd'), 'text/html', LIMITS, allowAnyAddress),
    ).rejects.toThrow(OutboundFetchError);
  });

  it('refuses a redirect into a scheme it cannot fetch', async () => {
    handler = () => ({ status: 302, headers: { location: 'file:///etc/passwd' } });

    await expect(fetchFrom('/escape')).rejects.toThrow(OutboundFetchError);
  });
});

describe('fetchResource, under the real policy', () => {
  it('refuses an address given outright', async () => {
    handler = () => ({ body: 'should never be read' });

    await expect(fetchResource(new URL(origin), 'text/html', LIMITS)).rejects.toThrow(
      OutboundFetchError,
    );
  });

  it('refuses the same address spelled as a number', async () => {
    await expect(fetchResource(new URL('http://2130706433/'), 'text/html', LIMITS)).rejects.toThrow(
      OutboundFetchError,
    );
  });

  it('refuses a redirect that turns towards a private address', async () => {
    handler = (path) =>
      path === '/hop'
        ? { status: 302, headers: { location: 'http://169.254.169.254/latest/meta-data/' } }
        : { body: 'unreachable' };

    await expect(
      fetchResource(new URL('/hop', origin), 'text/html', LIMITS, (address) =>
        address === '127.0.0.1' ? true : !address.startsWith('169.254.'),
      ),
    ).rejects.toThrow(OutboundFetchError);
  });
});

describe('postResource', () => {
  const post = (path: string) =>
    postResource(
      new URL(path, origin),
      { headers: { 'content-type': 'application/json' }, body: Buffer.from('{}') },
      2_000,
      allowAnyAddress,
    );

  it('answers with the status and the beginning of what came back', async () => {
    handler = () => ({ status: 400, body: 'Bad payload' });
    expect(await post('/hook')).toEqual({ status: 400, excerpt: 'Bad payload' });
  });

  it('answers a redirect as it is, without following it', async () => {
    handler = () => ({ status: 302, headers: { location: '/elsewhere' } });
    expect((await post('/hook')).status).toBe(302);
  });

  it('refuses an address outside the public internet under the real policy', async () => {
    await expect(
      postResource(new URL('/hook', origin), { headers: {}, body: Buffer.from('') }, 2_000),
    ).rejects.toBeInstanceOf(OutboundFetchError);
  });
});
