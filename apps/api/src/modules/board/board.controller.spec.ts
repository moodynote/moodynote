import { createBoardDoc, createElement, decodeBoardDoc } from '@moodynote/board-doc';
import type { BoardId } from '@moodynote/shared-types';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { raw } from 'express';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import * as Y from 'yjs';
import { AppExceptionFilter } from '../../common/errors/app-exception.filter';
import { BoardInternalController } from './board-internal.controller';
import { BoardThumbnailService } from './board-thumbnail.service';
import { BoardController } from './board.controller';
import { BoardService } from './board.service';

const BOARD = '11111111-1111-4111-8111-111111111111' as BoardId;

const sampleDoc = (text: string): Y.Doc => {
  const doc = createBoardDoc(BOARD);
  createElement(doc, {
    type: 'note',
    x: 0,
    y: 0,
    width: 200,
    height: 120,
    data: { variant: 'flat', color: '#ffffff' },
    text,
  });
  return doc;
};

const docWithManyWriters = (): Y.Doc => {
  const doc = sampleDoc('a busy board');
  for (let writer = 1; writer <= 3000; writer += 1) {
    doc.clientID = 4_000_000_000 + writer;
    doc.getMap('elements').set(`writer-${writer}`, writer);
  }
  return doc;
};

// Superagent buffers an octet-stream into text unless told to keep the bytes.
const readBytes = (pending: request.Test): request.Test =>
  pending.buffer().parse((response, callback) => {
    const chunks: Buffer[] = [];
    response.on('data', (chunk: Buffer) => chunks.push(chunk));
    response.on('end', () => callback(null, Buffer.concat(chunks)));
  });

describe('BoardController document routes', () => {
  const boards = {
    loadDocument: jest.fn<Promise<Uint8Array>, [BoardId]>(),
    applyUpdate: jest.fn<Promise<Uint8Array>, [BoardId, Uint8Array]>(),
  };

  let app: INestApplication;
  let server: Server;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [BoardController, BoardInternalController],
      providers: [
        { provide: BoardService, useValue: boards },
        { provide: BoardThumbnailService, useValue: {} },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.use(raw({ type: 'application/octet-stream' }));
    app.useGlobalFilters(new AppExceptionFilter());
    await app.init();
    server = app.getHttpServer() as Server;
  });

  afterAll(async () => {
    await app?.close();
  });

  it('sends the stored state back byte for byte', async () => {
    const stored = Y.encodeStateAsUpdate(sampleDoc('hello'));
    boards.loadDocument.mockResolvedValue(stored);

    const response = await readBytes(request(server).get(`/boards/${BOARD}/doc`)).expect(200);

    const body = response.body as Buffer;
    expect(response.headers['content-type']).toContain('application/octet-stream');
    expect(new Uint8Array(body)).toEqual(stored);
    expect(decodeBoardDoc(new Uint8Array(body)).getMap('elements').size).toBe(1);
  });

  it('answers a write with the merged state, also byte for byte', async () => {
    const merged = Y.encodeStateAsUpdate(sampleDoc('merged'));
    boards.applyUpdate.mockResolvedValue(merged);

    const response = await readBytes(
      request(server)
        .put(`/internal/boards/${BOARD}/doc`)
        .set('Content-Type', 'application/octet-stream')
        .send(Buffer.from(Y.encodeStateAsUpdate(sampleDoc('mine')))),
    ).expect(200);

    expect(new Uint8Array(response.body as Buffer)).toEqual(merged);
  });

  it('can be read and saved over fetch however many people have written on the board', async () => {
    const busy = Y.encodeStateAsUpdate(docWithManyWriters());
    boards.loadDocument.mockResolvedValue(busy);
    boards.applyUpdate.mockResolvedValue(busy);

    // Not supertest: the realtime service saves through fetch, which refuses large headers.
    const listening = server.listen(0);
    const { port } = listening.address() as AddressInfo;
    const origin = `http://127.0.0.1:${port}`;

    const loaded = await fetch(`${origin}/boards/${BOARD}/doc`);
    const saved = await fetch(`${origin}/internal/boards/${BOARD}/doc`, {
      method: 'PUT',
      headers: { 'content-type': 'application/octet-stream' },
      body: new Uint8Array(busy),
    });

    expect(new Uint8Array(await loaded.arrayBuffer())).toEqual(busy);
    expect(new Uint8Array(await saved.arrayBuffer())).toEqual(busy);
  });

  it('refuses a body that is not raw bytes', async () => {
    await request(server).put(`/internal/boards/${BOARD}/doc`).send({ not: 'bytes' }).expect(400);
  });

  it('no longer takes a write on the public route', async () => {
    await request(server)
      .put(`/boards/${BOARD}/doc`)
      .set('Content-Type', 'application/octet-stream')
      .send(Buffer.from(Y.encodeStateAsUpdate(sampleDoc('mine'))))
      .expect(404);
    expect(boards.applyUpdate).not.toHaveBeenCalled();
  });

  it('answers 404 for an id that is not a uuid, without touching the service', async () => {
    await request(server).get('/boards/not-a-uuid/doc').expect(404);
    expect(boards.loadDocument).not.toHaveBeenCalled();
  });

  it('says a refusal in JSON, though the route answers in bytes', async () => {
    const response = await request(server).get('/boards/not-a-uuid/doc').expect(404);

    expect(response.headers['content-type']).toMatch(/^application\/json/);
    expect(response.body).toMatchObject({ error: { code: 'BOARD_NOT_FOUND' } });
  });
});
