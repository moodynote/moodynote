import {
  instanceSettingsUpdateSchema,
  oidcCheckRequestSchema,
  oidcSettingsUpdateSchema,
  setupAccessSchema,
  setupEmailSchema,
  smtpSettingsUpdateSchema,
  type InstanceSettings,
  type InstanceSettingsUpdate,
  type OidcCheck,
  type OidcCheckRequest,
  type OidcSettingsResponse,
  type OidcSettingsUpdate,
  type SetupAccess,
  type SetupEmail,
  type SmtpSettings,
  type SmtpSettingsResponse,
  type SmtpSettingsUpdate,
  type SmtpTestResult,
} from '@moodynote/shared-types';
import { Body, Controller, Delete, Get, HttpCode, Patch, Post, Put } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, RequireGlobalRole } from '../../common/decorators/auth.decorators';
import { ZodBody } from '../../common/pipes/zod-body.pipe';
import type { AccessTokenClaims } from '../auth/token.service';
import { InstanceService } from './instance.service';
import { OidcSettingsService } from './oidc-settings.service';
import { SmtpService } from './smtp.service';

@ApiTags('instance')
@RequireGlobalRole('owner')
@Controller('instance')
export class InstanceController {
  constructor(
    private readonly instance: InstanceService,
    private readonly smtp: SmtpService,
    private readonly oidc: OidcSettingsService,
  ) {}

  @Get('settings')
  @ApiOperation({ summary: 'Instance configuration an admin can change at runtime' })
  getSettings(): Promise<InstanceSettings> {
    return this.instance.getSettings();
  }

  @Patch('settings')
  @ApiOperation({ summary: 'Change registration, upload limits, retention or telemetry' })
  updateSettings(
    @Body(new ZodBody(instanceSettingsUpdateSchema)) body: InstanceSettingsUpdate,
  ): Promise<InstanceSettings> {
    return this.instance.updateSettings(body);
  }

  @Post('setup/access')
  @HttpCode(200)
  @ApiOperation({ summary: "The first run's answer to who gets in" })
  setupAccess(@Body(new ZodBody(setupAccessSchema)) body: SetupAccess): Promise<InstanceSettings> {
    return this.instance.setupAccess(body);
  }

  @Post('setup/email')
  @HttpCode(200)
  @ApiOperation({ summary: "The first run's email step, done or postponed" })
  setupEmail(@Body(new ZodBody(setupEmailSchema)) body: SetupEmail): Promise<InstanceSettings> {
    return this.instance.setupEmail(body);
  }

  @Get('smtp')
  @ApiOperation({ summary: 'The mail server the instance sends email through' })
  async getSmtp(): Promise<SmtpSettingsResponse> {
    return { settings: await this.smtp.get() };
  }

  @Put('smtp')
  @ApiOperation({ summary: 'Set up the mail server; a password left out is kept' })
  setSmtp(
    @Body(new ZodBody(smtpSettingsUpdateSchema)) body: SmtpSettingsUpdate,
  ): Promise<SmtpSettings> {
    return this.smtp.set(body);
  }

  @Delete('smtp')
  @HttpCode(204)
  @ApiOperation({ summary: 'Stop sending email' })
  async removeSmtp(): Promise<void> {
    await this.smtp.remove();
  }

  @Post('smtp/test')
  @HttpCode(200)
  @ApiOperation({ summary: 'Send a test email to the admin asking' })
  testSmtp(@CurrentUser() claims: AccessTokenClaims): Promise<SmtpTestResult> {
    return this.smtp.test(claims.sub);
  }

  @Get('oidc')
  @ApiOperation({ summary: 'The OpenID Connect provider people sign in through' })
  getOidc(): Promise<OidcSettingsResponse> {
    return this.oidc.get();
  }

  @Put('oidc')
  @ApiOperation({ summary: 'Set up the provider; a client secret left out is kept' })
  setOidc(
    @Body(new ZodBody(oidcSettingsUpdateSchema)) body: OidcSettingsUpdate,
  ): Promise<OidcSettingsResponse> {
    return this.oidc.set(body);
  }

  @Delete('oidc')
  @HttpCode(204)
  @ApiOperation({ summary: 'Stop signing in through the provider' })
  async removeOidc(): Promise<void> {
    await this.oidc.remove();
  }

  @Post('oidc/check')
  @HttpCode(200)
  @ApiOperation({ summary: "Read the provider's discovery document" })
  checkOidc(@Body(new ZodBody(oidcCheckRequestSchema)) body: OidcCheckRequest): Promise<OidcCheck> {
    return this.oidc.check(body.issuerUrl);
  }
}
