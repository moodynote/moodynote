import {
  apiKeyCreateSchema,
  type ApiKey,
  type ApiKeyCreate,
  type ApiKeyCreated,
} from '@moodynote/shared-types';
import { Body, Controller, Delete, Get, HttpCode, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RefuseApiKey } from '../../common/decorators/auth.decorators';
import { ZodBody } from '../../common/pipes/zod-body.pipe';
import { UserRateLimit } from '../../common/rate-limit/user-rate-limit';
import { ApiKeyService } from './api-key.service';
import type { AccessTokenClaims } from './token.service';

const CREATE_RATE_LIMIT = { limit: 20, windowSeconds: 3600 };

@ApiTags('auth')
@Controller('auth/me/api-keys')
// A key never makes or revokes keys, so a leaked one can always be revoked by its owner.
@RefuseApiKey()
export class ApiKeyController {
  constructor(private readonly keys: ApiKeyService) {}

  @Get()
  @ApiOperation({ summary: 'Your live API keys, newest first' })
  list(@CurrentUser() claims: AccessTokenClaims): Promise<ApiKey[]> {
    return this.keys.list(claims.sub);
  }

  @Post()
  @UserRateLimit(CREATE_RATE_LIMIT)
  @ApiOperation({ summary: 'Make a key; its secret is in this answer and nowhere else' })
  create(
    @CurrentUser() claims: AccessTokenClaims,
    @Body(new ZodBody(apiKeyCreateSchema)) body: ApiKeyCreate,
  ): Promise<ApiKeyCreated> {
    return this.keys.create(claims.sub, body);
  }

  @Delete(':keyId')
  @HttpCode(204)
  @ApiOperation({ summary: 'Revoke a key' })
  revoke(@CurrentUser() claims: AccessTokenClaims, @Param('keyId') keyId: string): Promise<void> {
    return this.keys.revoke(claims.sub, keyId);
  }
}
