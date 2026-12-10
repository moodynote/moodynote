import {
  BadRequestException,
  Controller,
  Get,
  Header,
  Param,
  Put,
  Req,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { ServiceOnly } from '../../common/decorators/auth.decorators';
import { BoardService } from './board.service';
import { parseBoardId } from './parse-board-id';

@ApiExcludeController()
@Controller('internal/boards')
// The service token, not a user's: a save may land after the user's token has expired.
@ServiceOnly()
export class BoardInternalController {
  constructor(private readonly boards: BoardService) {}

  @Get(':boardId/doc')
  @Header('Content-Type', 'application/octet-stream')
  @Header('Cache-Control', 'no-store')
  async loadDocument(@Param('boardId') boardId: string): Promise<StreamableFile> {
    const { state } = await this.boards.loadDocument(parseBoardId(boardId));
    return new StreamableFile(state);
  }

  @Put(':boardId/doc')
  @Header('Content-Type', 'application/octet-stream')
  async saveDocument(
    @Param('boardId') boardId: string,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StreamableFile> {
    const update: unknown = request.body;
    if (!Buffer.isBuffer(update) || update.length === 0) {
      throw new BadRequestException('Expected a non-empty application/octet-stream body');
    }

    const saved = await this.boards.applyUpdate(parseBoardId(boardId), update);
    response.setHeader('X-State-Vector', Buffer.from(saved.stateVector).toString('base64'));
    return new StreamableFile(saved.state);
  }
}
