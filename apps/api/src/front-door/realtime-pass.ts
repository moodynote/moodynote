import type { NextFunction, Request, Response } from 'express';
import type { IncomingMessage } from 'node:http';
import { request as httpRequest } from 'node:http';
import { connect, type Socket } from 'node:net';
import type { Duplex } from 'node:stream';

const isRealtimePath = (url: string | undefined): boolean =>
  url !== undefined &&
  (url === '/realtime' || url.startsWith('/realtime/') || url.startsWith('/realtime?'));

export const realtimePass = (realtimeUrl: string) => {
  const { hostname, port } = new URL(realtimeUrl);
  const targetPort = Number(port === '' ? 80 : port);
  const openSockets = new Set<Duplex>();
  let isStopped = false;

  const requests = (request: Request, response: Response, next: NextFunction): void => {
    if (!isRealtimePath(request.originalUrl)) {
      next();
      return;
    }
    const upstream = httpRequest(
      {
        hostname,
        port: targetPort,
        method: request.method,
        path: request.originalUrl,
        headers: request.headers,
      },
      (upstreamResponse) => {
        response.writeHead(upstreamResponse.statusCode ?? 502, upstreamResponse.headers);
        upstreamResponse.pipe(response);
      },
    );
    upstream.on('error', () => {
      if (!response.headersSent) response.status(502).json(UNREACHABLE);
      else response.destroy();
    });
    request.pipe(upstream);
  };

  const upgrade = (request: IncomingMessage, socket: Duplex, head: Buffer): void => {
    if (isStopped || !isRealtimePath(request.url)) {
      socket.destroy();
      return;
    }
    const upstream: Socket = connect(targetPort, hostname, () => {
      const lines = [
        `${request.method ?? 'GET'} ${request.url ?? '/'} HTTP/${request.httpVersion}`,
      ];
      for (let index = 0; index < request.rawHeaders.length; index += 2) {
        lines.push(`${request.rawHeaders[index] ?? ''}: ${request.rawHeaders[index + 1] ?? ''}`);
      }
      upstream.write(`${lines.join('\r\n')}\r\n\r\n`);
      if (head.length > 0) upstream.write(head);
      upstream.pipe(socket);
      socket.pipe(upstream);
    });
    openSockets.add(socket);
    const close = () => {
      openSockets.delete(socket);
      upstream.destroy();
      socket.destroy();
    };
    upstream.on('error', close);
    socket.on('error', close);
    upstream.on('close', close);
    socket.on('close', close);
    // Node keeps a server socket half open after the client ends, which a WebSocket cannot use.
    socket.on('end', () => socket.end());
  };

  // A server waits for its open sockets before it closes, and a WebSocket does not end by itself.
  const stop = (): void => {
    isStopped = true;
    for (const socket of openSockets) socket.destroy();
  };

  return { requests, upgrade, stop };
};

const UNREACHABLE = {
  error: { code: 'REALTIME_UNREACHABLE', message: 'The realtime service did not answer' },
};
