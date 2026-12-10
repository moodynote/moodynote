import pino from 'pino';
import { createBoardApi } from './api-client';
import { createBoardHooks } from './board-hooks';
import { parseEnv } from './config/env';
import { createRealtimeServer } from './server';
import { createApiTokenCheck, createServiceTokenSigner } from './service-token';

const env = parseEnv(process.env);

const logger = pino({
  level: env.LOG_LEVEL,
  transport: env.NODE_ENV === 'development' ? { target: 'pino-pretty' } : undefined,
});

const api = createBoardApi({
  baseUrl: env.API_INTERNAL_URL,
  signServiceToken: createServiceTokenSigner(env.JWT_SECRET),
});

const server = createRealtimeServer({
  hooks: createBoardHooks({ api, logger }),
  version: env.APP_VERSION,
  acceptsApiToken: createApiTokenCheck(env.JWT_SECRET),
  onReset: (users, sockets) => logger.info({ users, sockets }, 'access changed, sockets reset'),
  onBoardsChanged: (boards, sockets) =>
    logger.info({ boards, sockets }, 'boards changed, sockets told'),
  onCommentsChanged: (sockets) => logger.info({ sockets }, 'comments changed, sockets told'),
  onNotificationsChanged: (users, sockets) =>
    logger.info({ users, sockets }, 'notifications changed, sockets told'),
});

void server.listen(env.REALTIME_PORT, '0.0.0.0').then(() => {
  logger.info({ port: env.REALTIME_PORT, version: env.APP_VERSION }, 'realtime service listening');
});

// Edits since the last debounced store exist only in memory here until destroy stores them.
const shutdown = (signal: string): void => {
  logger.info({ signal }, 'shutting down');
  const deadline = setTimeout(() => {
    logger.error({}, 'Shutdown ran out of time with documents unstored');
    process.exit(1);
  }, 15_000);

  void server.destroy().then(() => {
    clearTimeout(deadline);
    process.exit(0);
  });
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
