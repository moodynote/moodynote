import {
  accountDeletionSchema,
  type AccountDeletion,
  type AccountExportTicket,
} from '@moodynote/shared-types';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Logger,
  Param,
  Post,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser, Public, RefuseApiKey } from '../../common/decorators/auth.decorators';
import { TokenInvalidError } from '../../common/errors/app-error';
import { ZodBody } from '../../common/pipes/zod-body.pipe';
import { RateLimit } from '../../common/rate-limit/rate-limit.decorator';
import { UserRateLimit } from '../../common/rate-limit/user-rate-limit';
import { ENV } from '../../config/config.module';
import type { Env } from '../../config/env';
import { contentDisposition } from '../asset/content-disposition';
import { clearAssetCookie } from '../auth/asset-cookie';
import { clearRefreshCookie } from '../auth/refresh-cookie';
import type { AccessTokenClaims } from '../auth/token.service';
import { AccountClosureService } from './account-closure.service';
import { AccountExportService } from './account-export.service';
import { ExportTickets } from './export-tickets';

const EXPORT_RATE_LIMIT = { limit: 10, windowSeconds: 3600 };

const CLOSE_RATE_LIMIT = { address: { limit: 10, windowSeconds: 300 } };

// A ticket cannot be guessed; this limit only stops one machine flooding the route.
const TICKET_RATE_LIMIT = { address: { limit: 30, windowSeconds: 300 } };

@ApiTags('auth')
@Controller('auth/me')
@RefuseApiKey()
export class AccountController {
  constructor(
    private readonly closure: AccountClosureService,
    private readonly tickets: ExportTickets,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Delete()
  @HttpCode(204)
  @RateLimit(CLOSE_RATE_LIMIT)
  @ApiOperation({ summary: 'Delete your own account: shut now, gone within a month' })
  async close(
    @CurrentUser() claims: AccessTokenClaims,
    @Body(new ZodBody(accountDeletionSchema)) body: AccountDeletion,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.closure.closeOwn(claims.sub, body);
    clearRefreshCookie(response, this.env.PUBLIC_URL);
    clearAssetCookie(response, this.env.PUBLIC_URL);
    response.setHeader('Clear-Site-Data', '"cache"');
  }

  // Issued against the access token: a cookie the browser sends by itself could not be revoked.
  @Post('export')
  @UserRateLimit(EXPORT_RATE_LIMIT)
  @ApiOperation({ summary: 'A one-minute ticket to download your data once' })
  async ticket(@CurrentUser() claims: AccessTokenClaims): Promise<AccountExportTicket> {
    return { address: `/api/auth/export/${await this.tickets.issue(claims.sub)}` };
  }
}

@ApiTags('auth')
@Controller('auth/export')
export class AccountExportController {
  private readonly logger = new Logger(AccountExportController.name);

  constructor(
    private readonly exporter: AccountExportService,
    private readonly tickets: ExportTickets,
  ) {}

  @Public()
  @Get(':ticket')
  @RateLimit(TICKET_RATE_LIMIT)
  @ApiOperation({ summary: 'Your data, as one zip written as it is sent' })
  async export(@Param('ticket') ticket: string, @Res() response: Response): Promise<void> {
    const userId = await this.tickets.take(ticket);
    if (userId === null) throw new TokenInvalidError();
    // Read before the first byte goes, so that a refusal is still an ordinary error response.
    const plan = await this.exporter.plan(userId);

    const today = new Date().toISOString().slice(0, 10);
    response.setHeader('Content-Type', 'application/zip');
    response.setHeader(
      'Content-Disposition',
      contentDisposition('attachment', `moodynote-data-${today}.zip`),
    );
    response.setHeader('Cache-Control', 'no-store');
    try {
      await this.exporter.write(plan, response);
      response.end();
    } catch (error) {
      // Headers are sent: the download is cut short so a broken zip cannot pass for whole.
      this.logger.error({ err: error, userId }, 'A data download broke off');
      response.destroy(error instanceof Error ? error : undefined);
    }
  }
}
