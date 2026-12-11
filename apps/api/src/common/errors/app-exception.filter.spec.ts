import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { AppExceptionFilter } from './app-exception.filter';

describe('AppExceptionFilter', () => {
  let app: INestApplication;
  let server: Server;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({}).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalFilters(new AppExceptionFilter());
    await app.init();
    server = app.getHttpServer() as Server;
  });

  afterAll(async () => {
    await app?.close();
  });

  it('answers a route that does not exist with a code of its own', async () => {
    const answer = await request(server).get('/api/no-such-route').expect(404);

    expect(answer.body).toEqual({
      error: { code: 'ROUTE_NOT_FOUND', message: 'Cannot GET /api/no-such-route' },
    });
  });
});
