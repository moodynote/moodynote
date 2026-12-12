import express, { type Express } from 'express';
import { once } from 'node:events';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { connect, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import request from 'supertest';
import { clientAddressFrom } from './client-address';
import { onlyOnInternalPort } from './internal-port';
import { realtimePass } from './realtime-pass';
import { securityHeaders } from './security-headers';
import { shutDownInOrder } from './shutdown';
import { webPages } from './web-pages';

const listenOnFreePort = (server: Server): Promise<number> =>
  new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port));
  });

const waitUntil = async (done: () => boolean): Promise<void> => {
  for (let tries = 0; tries < 100 && !done(); tries += 1) {
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
};

const closeServer = (server: Server): Promise<void> =>
  new Promise((resolve) => {
    server.closeAllConnections();
    server.close(() => resolve());
  });

describe("the visitor's address", () => {
  const app = (header?: string): Express => {
    const expressApp = express();
    expressApp.set('trust proxy', 1);
    if (header !== undefined) expressApp.use(clientAddressFrom(header));
    expressApp.get('/', (incoming, response) => response.json({ ip: incoming.ip }));
    return expressApp;
  };

  it('is the header the edge writes, when the instance names one', async () => {
    const { body } = await request(app('CF-Connecting-IP'))
      .get('/')
      .set('X-Forwarded-For', '172.18.0.1')
      .set('CF-Connecting-IP', '203.0.113.7');
    expect(body.ip).toBe('203.0.113.7');
  });

  it('is X-Forwarded-For when the header is missing or holds no address, or none is named', async () => {
    const named = app('CF-Connecting-IP');
    expect((await request(named).get('/').set('X-Forwarded-For', '198.51.100.4')).body.ip).toBe(
      '198.51.100.4',
    );
    expect(
      (
        await request(named)
          .get('/')
          .set('X-Forwarded-For', '198.51.100.4')
          .set('CF-Connecting-IP', 'not-an-address')
      ).body.ip,
    ).toBe('198.51.100.4');
    expect(
      (
        await request(app())
          .get('/')
          .set('X-Forwarded-For', '198.51.100.4')
          .set('CF-Connecting-IP', '203.0.113.7')
      ).body.ip,
    ).toBe('198.51.100.4');
  });
});

describe('the security headers', () => {
  const app = (publicUrl: string): Express => {
    const expressApp = express();
    expressApp.use(securityHeaders(publicUrl));
    expressApp.get('/', (_, response) => response.end());
    expressApp.get('/pdf', (_, response) => {
      response.setHeader('Content-Security-Policy', 'sandbox allow-scripts');
      response.end();
    });
    return expressApp;
  };

  it('are on every answer, and a route with a policy of its own keeps it', async () => {
    const plain = await request(app('https://moodynote.example')).get('/');
    expect(plain.headers['x-frame-options']).toBe('DENY');
    expect(plain.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(plain.headers['strict-transport-security']).toContain('max-age=63072000');

    const pdf = await request(app('https://moodynote.example')).get('/pdf');
    expect(pdf.headers['content-security-policy']).toBe('sandbox allow-scripts');
  });

  it('leave out Strict-Transport-Security on plain HTTP', async () => {
    const plain = await request(app('http://localhost:4173')).get('/');
    expect(plain.headers['strict-transport-security']).toBeUndefined();
  });
});

describe('the internal routes', () => {
  it('answer on the internal port and on no other', async () => {
    const app = express();
    const internal = createServer(app);
    const internalPort = await listenOnFreePort(internal);
    app.use('/api/internal', onlyOnInternalPort(internalPort));
    app.get('/api/internal/ping', (_, response) => response.json({ ok: true }));
    const outside = createServer(app);
    const outsidePort = await listenOnFreePort(outside);

    try {
      const inside = await fetch(`http://127.0.0.1:${String(internalPort)}/api/internal/ping`);
      expect(inside.status).toBe(200);
      const refused = await fetch(`http://127.0.0.1:${String(outsidePort)}/api/internal/ping`);
      expect(refused.status).toBe(404);
    } finally {
      await closeServer(internal);
      await closeServer(outside);
    }
  });
});

describe('the pages', () => {
  let root: string;
  let app: Express;
  const script = 'console.log("a script long enough to be worth compressing");'.repeat(40);

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'moodynote-pages-'));
    await mkdir(join(root, 'assets'));
    await writeFile(join(root, 'index.html'), '<!doctype html><title>Moodynote</title>');
    await writeFile(join(root, 'theme-boot.js'), 'boot();');
    await writeFile(join(root, 'assets', 'index-abc.js'), script);
    await writeFile(join(root, 'assets', 'index-abc.js.br'), brotliCompressSync(script));
    await writeFile(join(root, 'assets', 'index-abc.js.gz'), gzipSync(script));
    await writeFile(join(tmpdir(), 'moodynote-outside.txt'), 'not for anyone');

    app = express();
    app.use(webPages(root));
    app.get('/api/health', (_, response) => response.json({ status: 'ok' }));
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('answers the page, asked again every time, for the root and for any path the app routes', async () => {
    for (const path of ['/', '/w/123/b/456', '/s/a-share-token']) {
      const page = await request(app).get(path);
      expect(page.status).toBe(200);
      expect(page.headers['content-type']).toBe('text/html; charset=utf-8');
      expect(page.headers['cache-control']).toBe('no-cache');
      expect(page.text).toContain('<title>Moodynote</title>');
    }
  });

  it('keeps the hashed files a year, in the encoding the browser takes', async () => {
    const brotli = await request(app)
      .get('/assets/index-abc.js')
      .set('Accept-Encoding', 'gzip, br');
    expect(brotli.headers['content-encoding']).toBe('br');
    expect(brotli.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(brotli.headers.vary).toBe('Accept-Encoding');
    expect(brotli.headers['content-type']).toBe('text/javascript; charset=utf-8');
    expect(brotli.text).toBe(script);

    const gzip = await request(app)
      .get('/assets/index-abc.js')
      .set('Accept-Encoding', 'gzip, br;q=0');
    expect(gzip.headers['content-encoding']).toBe('gzip');
    expect(gzip.text).toBe(script);

    const plain = await request(app).get('/assets/index-abc.js').set('Accept-Encoding', 'identity');
    expect(plain.headers['content-encoding']).toBeUndefined();
    expect(plain.text).toBe(script);
  });

  it('says a missing asset is missing, rather than answering it with the page', async () => {
    expect((await request(app).get('/assets/index-gone.js')).status).toBe(404);
  });

  it('answers the same file again with nothing when the browser has it', async () => {
    const first = await request(app).get('/theme-boot.js');
    const again = await request(app)
      .get('/theme-boot.js')
      .set('If-None-Match', String(first.headers.etag));
    expect(again.status).toBe(304);
  });

  it('leaves the API its own paths, and nothing outside the folder is reachable', async () => {
    expect((await request(app).get('/api/health')).body).toEqual({ status: 'ok' });
    const outside = await request(app).get('/..%2Fmoodynote-outside.txt');
    expect(outside.text).not.toContain('not for anyone');
  });
});

describe('the realtime service, passed on', () => {
  let realtime: Server;
  let front: Server;
  let frontPort: number;
  let pass: ReturnType<typeof realtimePass>;

  const openPassedSocket = async (): Promise<Socket> => {
    const socket = connect(frontPort, '127.0.0.1');
    socket.write(
      'GET /realtime HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n',
    );
    await Promise.race([once(socket, 'data'), once(socket, 'close')]);
    return socket;
  };

  beforeAll(async () => {
    realtime = createServer((incoming, response) => {
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ service: 'realtime', url: incoming.url }));
    });
    realtime.on('upgrade', (incoming, socket) => {
      socket.write(
        `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nX-Seen: ${incoming.url ?? ''}\r\n\r\n`,
      );
      socket.on('data', (chunk) => socket.write(chunk));
      socket.on('end', () => socket.end());
    });
    const realtimePort = await listenOnFreePort(realtime);

    pass = realtimePass(`http://127.0.0.1:${String(realtimePort)}`);
    const app = express();
    app.use(pass.requests);
    app.get('/api/health', (_, response) => response.json({ service: 'api' }));
    front = createServer(app);
    front.on('upgrade', pass.upgrade);
    frontPort = await listenOnFreePort(front);
  });

  afterAll(async () => {
    await closeServer(front);
    await closeServer(realtime);
  });

  it('passes its requests on, and leaves the others alone', async () => {
    const health = await fetch(`http://127.0.0.1:${String(frontPort)}/realtime/health`);
    expect(await health.json()).toEqual({ service: 'realtime', url: '/realtime/health' });
    const api = await fetch(`http://127.0.0.1:${String(frontPort)}/api/health`);
    expect(await api.json()).toEqual({ service: 'api' });
  });

  it('passes its socket on, both ways', async () => {
    const socket = connect(frontPort, '127.0.0.1');
    const received: Buffer[] = [];
    socket.on('data', (chunk: Buffer) => received.push(chunk));
    await new Promise<void>((resolve) => socket.once('connect', () => resolve()));
    socket.write(
      'GET /realtime?board=1 HTTP/1.1\r\nHost: moodynote.example\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n',
    );
    const receivedText = () => Buffer.concat(received).toString();
    await waitUntil(() => receivedText().includes('\r\n\r\n'));
    expect(receivedText()).toContain('101 Switching Protocols');
    expect(receivedText()).toContain('X-Seen: /realtime?board=1');

    received.length = 0;
    socket.write('hello');
    await waitUntil(() => receivedText() === 'hello');
    expect(receivedText()).toBe('hello');
    socket.destroy();
  });

  it('closes a socket asked for anywhere else', async () => {
    const socket = connect(frontPort, '127.0.0.1');
    await new Promise<void>((resolve) => socket.once('connect', () => resolve()));
    socket.write(
      'GET /api/health HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n',
    );
    await new Promise<void>((resolve) => socket.once('close', () => resolve()));
    expect(socket.destroyed).toBe(true);
  });

  it('lets its server close once stopped, with a socket open and another asked for', async () => {
    const openSocket = await openPassedSocket();
    expect(openSocket.destroyed).toBe(false);

    const closed = once(openSocket, 'close');
    pass.stop();
    await closed;
    const lateSocket = await openPassedSocket();
    expect(lateSocket.destroyed).toBe(true);

    front.close();
    await once(front, 'close');
  });
});

describe('the shutdown', () => {
  it('stores the board a dropped socket leaves behind before the database closes', async () => {
    const events: string[] = [];
    const internalServer = createServer((_, response) => {
      events.push('board stored');
      response.end();
    });
    const internalPort = await listenOnFreePort(internalServer);
    const storeBoard = async (): Promise<void> => {
      await new Promise((resolve) => setTimeout(resolve, 50));
      await fetch(`http://127.0.0.1:${String(internalPort)}`);
    };

    await shutDownInOrder({
      realtime: { stop: () => void storeBoard() },
      internalServer,
      closeApp: () => {
        events.push(internalServer.listening ? 'closed too early' : 'database closed');
        return Promise.resolve();
      },
      storeWindowMs: 500,
    });

    expect(events).toEqual(['board stored', 'database closed']);
  });
});
