import type { GlobalRole, UserId } from '@moodynote/shared-types';
import type { INestApplication } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { withRequestContext } from '../src/common/request-context';
import { sql } from 'drizzle-orm';
import { raw } from 'express';
import type Redis from 'ioredis';
import type { Server } from 'node:http';
import { join } from 'node:path';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AppExceptionFilter } from '../src/common/errors/app-exception.filter';
import { DATABASE, type Database } from '../src/database/database.module';
import { runMigrations } from '../src/database/migrate';
import { PasswordService } from '../src/modules/auth/password.service';
import { MAIL_TRANSPORT, type MailTransportFactory } from '../src/modules/mail/mail.service';
import { UserRepository } from '../src/modules/user/user.repository';
import { REDIS } from '../src/redis/redis.module';

export type TestContext = {
  app: INestApplication;
  db: Database;
  redis: Redis;
};

export const sentMail: (Record<string, unknown> & { server: string })[] = [];

const recordingTransport: MailTransportFactory = (config) => ({
  sendMail: (message) => {
    sentMail.push({ ...message, server: `${config.host}:${String(config.port)}` });
    return Promise.resolve({});
  },
});

export const createTestContext = async (): Promise<TestContext> => {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is required for integration tests');

  await runMigrations(databaseUrl, join(__dirname, '../src/database/migrations'));

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(MAIL_TRANSPORT)
    .useValue(recordingTransport)
    .compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });

  // Mirrors main.ts.
  app.setGlobalPrefix('api');
  app.set('trust proxy', 1);
  app.useGlobalFilters(new AppExceptionFilter());
  app.use(withRequestContext);
  app.use(cookieParser());
  app.use(raw({ type: 'application/octet-stream', limit: '32mb' }));
  await app.init();

  return {
    app,
    db: app.get<Database>(DATABASE),
    redis: app.get<Redis>(REDIS),
  };
};

export const resetState = async ({ db, redis }: TestContext): Promise<void> => {
  await db.execute(
    sql`truncate table users, organizations, instance_settings, workspaces, workspace_members, user_groups, user_group_members, workspace_group_access restart identity cascade`,
  );
  await redis.flushdb();
  sentMail.length = 0;
};

export const TEST_PASSWORD = 'a-sufficiently-long-password';

export const seedUser = async (
  context: TestContext,
  email: string,
  globalRole: GlobalRole = 'member',
): Promise<UserId> => {
  const users = context.app.get(UserRepository);
  const passwords = context.app.get(PasswordService);

  const row = await users.create({
    email,
    passwordHash: await passwords.hash(TEST_PASSWORD),
    displayName: email,
    globalRole,
  });

  return row.id as UserId;
};

export const signIn = async (server: Server, email: string): Promise<string> => {
  const response = await request(server)
    .post('/api/auth/login')
    .send({ email, password: TEST_PASSWORD })
    .expect(200);

  return response.body.accessToken as string;
};

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

export const findSetCookie = (
  headers: Record<string, unknown>,
  name: string,
): string | undefined => {
  const setCookieHeader = headers['set-cookie'];
  const values = Array.isArray(setCookieHeader)
    ? (setCookieHeader as string[])
    : typeof setCookieHeader === 'string'
      ? [setCookieHeader]
      : [];
  return values.find((value) => value.startsWith(`${name}=`));
};

export const cookieValue = (directive: string): string =>
  directive.slice(directive.indexOf('=') + 1, directive.indexOf(';'));

// Drizzle's message is the failed SQL; the constraint name is on the wrapped postgres.js error.
const describeErrorChain = (error: unknown): string => {
  const parts: string[] = [];
  let current: unknown = error;

  while (current instanceof Error) {
    const constraint: unknown = (current as { constraint_name?: unknown }).constraint_name;
    if (typeof constraint === 'string') parts.push(constraint);
    parts.push(current.message);
    current = current.cause;
  }

  return parts.join('\n');
};

export const expectConstraintViolation = async (
  statement: Promise<unknown>,
  constraint: string,
): Promise<void> => {
  let thrown: unknown;

  try {
    await statement;
  } catch (error) {
    thrown = error;
  }

  if (thrown === undefined) {
    throw new Error(`Expected ${constraint} to reject the statement, but it was accepted`);
  }

  expect(describeErrorChain(thrown)).toContain(constraint);
};
