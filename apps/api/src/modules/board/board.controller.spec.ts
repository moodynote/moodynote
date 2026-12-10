import { createBoardDoc, createElement, decodeBoardDoc } from '@moodynote/board-doc';
import type { BoardId } from '@moodynote/shared-types';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { raw } from 'express';
import type { Server } from 'node:http';
import request from 'supertest';
import * as Y from 'yjs';
import { AppExceptionFilter } from '../../common/errors/app-exception.filter';
import { BoardInternalController } from './board-internal.controller';
import { BoardThumbnailService } from './board-thumbnail.service';
import { BoardController } from './board.controller';
import { BoardService, type BoardDocumentState } from './board.service';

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

const stateOf = (doc: Y.Doc): BoardDocumentState => ({
  state: Y.encodeStateAsUpdate(doc),
  stateVector: Y.encodeStateVector(doc),
});

// Superagent buffers an octet-stream into text unless told to keep the bytes.
const readBytes = (pending: request.Test): request.Test =>
  pending.buffer().parse((response, callback) => {
    const chunks: Buffer[] = [];
    response.on('data', (chunk: Buffer) => chunks.push(chunk));
    response.on('end', () => callback(null, Buffer.concat(chunks)));
  });

describe('BoardController document routes', () => {
  const boards = {
    loadDocument: jest.fn<Promise<BoardDocumentState>, [BoardId]>(),
    applyUpdate: jest.fn<Promise<BoardDocumentState>, [BoardId, Uint8Array]>(),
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
    const doc = sampleDoc('hello');
    const stored = stateOf(doc);
    boards.loadDocument.mockResolvedValue(stored);

    const response = await readBytes(request(server).get(`/boards/${BOARD}/doc`)).expect(200);

    const body = response.body as Buffer;
    expect(response.headers['content-type']).toContain('application/octet-stream');
    expect(new Uint8Array(body)).toEqual(stored.state);
    expect(decodeBoardDoc(new Uint8Array(body)).getMap('elements').size).toBe(1);
  });

  it('publishes the state vector as base64, so a client can ask for a delta', async () => {
    const stored = stateOf(sampleDoc('hello'));
    boards.loadDocument.mockResolvedValue(stored);

    const response = await readBytes(request(server).get(`/boards/${BOARD}/doc`)).expect(200);

    const header = response.headers['x-state-vector']!;
    expect(new Uint8Array(Buffer.from(header, 'base64'))).toEqual(stored.stateVector);
  });

  it('answers a write with the merged state, also byte for byte', async () => {
    const merged = stateOf(sampleDoc('merged'));
    boards.applyUpdate.mockResolvedValue(merged);

    const response = await readBytes(
      request(server)
        .put(`/internal/boards/${BOARD}/doc`)
        .set('Content-Type', 'application/octet-stream')
        .send(Buffer.from(Y.encodeStateAsUpdate(sampleDoc('mine')))),
    ).expect(200);

    expect(new Uint8Array(response.body as Buffer)).toEqual(merged.state);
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
