import 'reflect-metadata';

import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import { withRequestContext } from './common/request-context';
import { raw } from 'express';
import { Logger } from 'nestjs-pino';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { AppModule } from './app.module';
import { AppExceptionFilter } from './common/errors/app-exception.filter';
import { parseEnv } from './config/env';
import { runMigrations } from './database/migrate';
import { reconcileWorkspaceRoots } from './database/reconcile';
import { clientAddressFrom } from './front-door/client-address';
import { onlyOnInternalPort } from './front-door/internal-port';
import { realtimePass } from './front-door/realtime-pass';
import { securityHeaders } from './front-door/security-headers';
import { shutDownInOrder } from './front-door/shutdown';
import { webPages } from './front-door/web-pages';

const bootstrap = async (): Promise<void> => {
  const env = parseEnv(process.env);

  if (env.AUTO_MIGRATE_ENABLED) {
    const result = await runMigrations(env.DATABASE_URL, join(__dirname, 'database/migrations'));
    process.stdout.write(`migrations applied in ${result.durationMs}ms\n`);

    const repairedWorkspaceCount = await reconcileWorkspaceRoots(env.DATABASE_URL);
    if (repairedWorkspaceCount > 0)
      process.stdout.write(`root board created for ${repairedWorkspaceCount} workspace(s)\n`);
  }

  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  app.flushLogs();

  app.setGlobalPrefix('api');
  // A count, never true: trusting every hop lets the caller choose its own address.
  app.set('trust proxy', env.TRUST_PROXY_HOPS);
  app.disable('x-powered-by');
  if (env.CLIENT_IP_HEADER !== undefined) app.use(clientAddressFrom(env.CLIENT_IP_HEADER));
  app.use(securityHeaders(env.PUBLIC_URL));
  app.use('/api/internal', onlyOnInternalPort(env.API_INTERNAL_PORT));
  const realtime = realtimePass(env.REALTIME_INTERNAL_URL);
  app.use(realtime.requests);
  if (env.WEB_ROOT !== undefined) app.use(webPages(env.WEB_ROOT));
  app.useGlobalFilters(new AppExceptionFilter());
  app.use(withRequestContext);
  app.use(cookieParser());
  app.use(raw({ type: 'application/octet-stream', limit: '51mb' }));

  if (env.NODE_ENV !== 'production' && env.DEV_CORS_ORIGIN) {
    app.enableCors({ origin: env.DEV_CORS_ORIGIN, credentials: true });
  }

  // Off in production by default: the explorer maps every route for anyone who asks.
  if (env.API_DOCS_ENABLED ?? env.NODE_ENV !== 'production') {
    const openApi = new DocumentBuilder()
      .setTitle('Moodynote API')
      .setDescription('Self-hosted infinite canvas for collaborative moodboards')
      .setVersion(env.APP_VERSION)
      .addBearerAuth({ type: 'http', scheme: 'bearer' }, 'access-token')
      .addApiKey({ type: 'apiKey', name: 'Authorization', in: 'header' }, 'api-key')
      .build();
    SwaggerModule.setup('api/docs', app, () => SwaggerModule.createDocument(app, openApi));
  }

  await app.listen(env.API_PORT, '0.0.0.0');
  (app.getHttpServer() as ReturnType<typeof createServer>).on('upgrade', realtime.upgrade);
  const internalServer = createServer(app.getHttpAdapter().getInstance());
  internalServer.listen(env.API_INTERNAL_PORT, '0.0.0.0');

  // As the first process of a container, the API ends only when it exits by itself.
  const shutdown = (): void => {
    void shutDownInOrder({ realtime, internalServer, closeApp: () => app.close() }).then(
      () => process.exit(0),
      exitWithError,
    );
  };
  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
};

const exitWithError = (error: unknown): void => {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exit(1);
};

void bootstrap().catch(exitWithError);
