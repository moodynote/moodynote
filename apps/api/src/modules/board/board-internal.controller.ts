import {
  BadRequestException,
  Controller,
  Get,
  Header,
  Param,
  Put,
  Req,
  StreamableFile,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request } from 'express';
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
    return new StreamableFile(await this.boards.loadDocument(parseBoardId(boardId)));
  }

  @Put(':boardId/doc')
  @Header('Content-Type', 'application/octet-stream')
  async saveDocument(
    @Param('boardId') boardId: string,
    @Req() request: Request,
  ): Promise<StreamableFile> {
    const update: unknown = request.body;
    if (!Buffer.isBuffer(update) || update.length === 0) {
      throw new BadRequestException('Expected a non-empty application/octet-stream body');
    }

    return new StreamableFile(await this.boards.applyUpdate(parseBoardId(boardId), update));
  }
}
