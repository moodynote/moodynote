import Redis from 'ioredis';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import pino from 'pino';
import postgres from 'postgres';
import { parseEnv } from './config/env';
import { convertVideo } from './video/convert';
import { videoPorts } from './video/ports';
import { runVideoQueue } from './video/queue';

const env = parseEnv(process.env);

const logger = pino({
  level: env.LOG_LEVEL,
  transport: env.NODE_ENV === 'development' ? { target: 'pino-pretty' } : undefined,
});

const sql = postgres(env.DATABASE_URL, { max: 2 });
const blockingRedis = new Redis(env.REDIS_URL, { maxRetriesPerRequest: null });
const commandRedis = new Redis(env.REDIS_URL);
const ports = videoPorts(env, sql);
const videoQueue = runVideoQueue(
  blockingRedis,
  commandRedis,
  (job, folder) => convertVideo(job, folder, ports),
  logger,
);

const handleRequest = (request: IncomingMessage, response: ServerResponse): void => {
  if (request.url === '/health') {
    void answerHealth(response);
    return;
  }

  response.writeHead(404, { 'content-type': 'application/json' });
  response.end(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Unknown route' } }));
};

const answerHealth = async (response: ServerResponse): Promise<void> => {
  // Null when Redis does not answer.
  const videoCounts = await videoQueue.counts().catch(() => null);
  response.writeHead(200, { 'content-type': 'application/json' });
  response.end(
    JSON.stringify({
      status: 'ok',
      service: 'worker',
      version: env.APP_VERSION,
      uptimeSeconds: Math.floor(process.uptime()),
      queues: { video: videoCounts },
    }),
  );
};

const server = createServer(handleRequest);

server.listen(env.WORKER_PORT, '0.0.0.0', () => {
  logger.info({ port: env.WORKER_PORT, version: env.APP_VERSION }, 'worker service listening');
});

const shutdown = (signal: string): void => {
  logger.info({ signal }, 'shutting down');
  videoQueue.stop();
  server.close(() => {
    void Promise.all([sql.end(), blockingRedis.quit(), commandRedis.quit()]).finally(() =>
      process.exit(0),
    );
  });
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
