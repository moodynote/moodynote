import {
  bootstrapRequestSchema,
  inviteAcceptSchema,
  inviteTokenSchema,
  loginRequestSchema,
  passwordChangeSchema,
  profileUpdateSchema,
  registerRequestSchema,
  welcomeSchema,
  type AuthCapabilities,
  type BootstrapRequest,
  type CurrentUser,
  type InviteAccept,
  type InvitePreview,
  type LoginRequest,
  type PasswordChange,
  type ProfileUpdate,
  type RegisterRequest,
  type SessionResponse,
  type Welcome,
} from '@moodynote/shared-types';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import {
  CurrentUser as Claims,
  Public,
  RefuseApiKey,
} from '../../common/decorators/auth.decorators';
import {
  InviteNotFoundError,
  TokenInvalidError,
  UploadTooLargeError,
} from '../../common/errors/app-error';
import { ZodBody } from '../../common/pipes/zod-body.pipe';
import { RateLimit } from '../../common/rate-limit/rate-limit.decorator';
import { ENV } from '../../config/config.module';
import type { Env } from '../../config/env';
import { clearAssetCookie, setAssetCookie } from './asset-cookie';
import { AuthService, type AuthResult } from './auth.service';
import { clearRefreshCookie, REFRESH_COOKIE_NAME, setRefreshCookie } from './refresh-cookie';
import { TokenService, type AccessTokenClaims } from './token.service';
import { OidcRefused, OidcService } from './oidc/oidc.service';
import { AuditService } from '../audit/audit.service';

// Loose by address, which a whole office shares; tight on wrong attempts per account, with a short
// window because anyone who knows an email address can trigger that lockout.
const SIGN_IN_RATE_LIMIT = {
  address: { limit: 60, windowSeconds: 300 },
  account: { limit: 10, windowSeconds: 900 },
};

// By address only: these routes name no account to guess at.
const CREDENTIAL_RATE_LIMIT = { address: { limit: 10, windowSeconds: 300 } };

const OIDC_RATE_LIMIT = { address: { limit: 60, windowSeconds: 300 } };

// An invite token cannot be guessed; this limit only stops one machine flooding the route.
const INVITE_READ_RATE_LIMIT = { address: { limit: 60, windowSeconds: 300 } };

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly tokens: TokenService,
    private readonly oidc: OidcService,
    private readonly audit: AuditService,
    @Inject(ENV) private readonly env: Env,
  ) {}

  @Public()
  @Get('capabilities')
  @ApiOperation({ summary: 'What this instance offers before sign-in' })
  getCapabilities(): Promise<AuthCapabilities> {
    return this.auth.getCapabilities();
  }

  @Public()
  @RateLimit(CREDENTIAL_RATE_LIMIT)
  @Post('bootstrap')
  @ApiOperation({ summary: 'Create the first SuperAdmin. Fails once any user exists.' })
  async bootstrap(
    @Body(new ZodBody(bootstrapRequestSchema)) body: BootstrapRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SessionResponse> {
    return this.respondWithSession(await this.auth.bootstrap(body), response);
  }

  @Public()
  @RateLimit(CREDENTIAL_RATE_LIMIT)
  @Post('register')
  @ApiOperation({ summary: 'Create an account, when public registration is enabled' })
  async register(
    @Body(new ZodBody(registerRequestSchema)) body: RegisterRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SessionResponse> {
    return this.respondWithSession(await this.auth.register(body), response);
  }

  @Public()
  @RateLimit(INVITE_READ_RATE_LIMIT)
  @Get('invites/:token')
  @ApiOperation({ summary: 'What an invite link offers, before the account exists' })
  previewInvite(@Param('token') token: string): Promise<InvitePreview> {
    return this.auth.previewInvite(parseInviteToken(token));
  }

  @Public()
  @RateLimit(CREDENTIAL_RATE_LIMIT)
  @Post('invites/:token/accept')
  @ApiOperation({ summary: 'Create the invited account, open registration or not' })
  async acceptInvite(
    @Param('token') token: string,
    @Body(new ZodBody(inviteAcceptSchema)) body: InviteAccept,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SessionResponse> {
    return this.respondWithSession(
      await this.auth.acceptInvite(parseInviteToken(token), body),
      response,
    );
  }

  @Public()
  @RateLimit(SIGN_IN_RATE_LIMIT)
  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Exchange email and password for a session' })
  async login(
    @Body(new ZodBody(loginRequestSchema)) body: LoginRequest,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SessionResponse> {
    return this.respondWithSession(await this.auth.login(body), response);
  }

  @Public()
  @RateLimit(OIDC_RATE_LIMIT)
  @Get('oidc/start')
  @ApiOperation({ summary: 'Go to the provider to sign in, then come back to `next`' })
  async startOidc(@Query('next') next: unknown, @Res() response: Response): Promise<void> {
    try {
      response.redirect(302, await this.oidc.start(typeof next === 'string' ? next : '/'));
    } catch (error) {
      response.redirect(302, this.signInRefusedUrl(error));
    }
  }

  @Public()
  @RateLimit(OIDC_RATE_LIMIT)
  @Get('oidc/callback')
  @ApiOperation({
    summary: 'Back from the provider: a session, or the sign-in page saying why not',
  })
  async oidcCallback(
    @Query() query: Record<string, unknown>,
    @Res() response: Response,
  ): Promise<void> {
    try {
      const { result, next } = await this.oidc.callback(query);
      this.respondWithSession(result, response);
      response.redirect(302, `${this.origin()}${next}`);
    } catch (error) {
      if (error instanceof OidcRefused) {
        await this.audit.record('auth.sign_in_refused', {
          actorId: null,
          metadata: { via: 'oidc', reason: error.reason },
        });
      }
      response.redirect(302, this.signInRefusedUrl(error));
    }
  }

  // Public: the credential is the refresh cookie, since the access token has already expired.
  @Public()
  @Post('refresh')
  @HttpCode(200)
  @ApiOperation({ summary: 'Rotate the refresh cookie and issue a new access token' })
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<SessionResponse> {
    const token = this.readRefreshToken(request);
    if (!token) throw new TokenInvalidError();

    try {
      return this.respondWithSession(await this.auth.refresh(token), response);
    } catch (error) {
      // The cookie is dead either way; leaving it would only loop on failing refreshes.
      clearRefreshCookie(response, this.env.PUBLIC_URL);
      clearAssetCookie(response, this.env.PUBLIC_URL);
      throw error;
    }
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  @ApiOperation({ summary: 'Revoke the session family and clear the cookies and cached bytes' })
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.auth.logout(this.readRefreshToken(request));
    clearRefreshCookie(response, this.env.PUBLIC_URL);
    // The server cannot revoke the asset cookie, so signing out takes it out of the browser.
    clearAssetCookie(response, this.env.PUBLIC_URL);
    // Pictures sit in the browser cache as immutable after the cookie is gone. Safari ignores this.
    response.setHeader('Clear-Site-Data', '"cache"');
  }

  @Get('me')
  @ApiOperation({ summary: 'The signed-in user' })
  me(@Claims() claims: AccessTokenClaims): Promise<CurrentUser> {
    return this.auth.currentUser(claims.sub);
  }

  @Patch('me')
  @ApiOperation({ summary: 'Change your own display name or personal name' })
  updateProfile(
    @Claims() claims: AccessTokenClaims,
    @Body(new ZodBody(profileUpdateSchema)) body: ProfileUpdate,
  ): Promise<CurrentUser> {
    return this.auth.updateProfile(claims.sub, body);
  }

  @Post('me/welcome')
  @HttpCode(200)
  @ApiOperation({ summary: 'Choose your name and colour on the way in' })
  welcome(
    @Claims() claims: AccessTokenClaims,
    @Body(new ZodBody(welcomeSchema)) body: Welcome,
  ): Promise<CurrentUser> {
    return this.auth.welcome(claims.sub, claims.gr, body);
  }

  @Post('me/practiced')
  @HttpCode(200)
  @ApiOperation({ summary: 'Mark the practice wall as finished or skipped' })
  practiced(@Claims() claims: AccessTokenClaims): Promise<CurrentUser> {
    return this.auth.markPracticed(claims.sub);
  }

  @Post('me/avatar')
  @ApiOperation({ summary: 'Set your picture, replacing the previous one' })
  setAvatar(@Claims() claims: AccessTokenClaims, @Req() request: Request): Promise<CurrentUser> {
    const bytes: unknown = request.body;
    // The raw parser only fills the body for application/octet-stream; anything else is not bytes.
    if (!Buffer.isBuffer(bytes)) throw new UploadTooLargeError(0, 0);
    return this.auth.setAvatar(claims.sub, bytes);
  }

  @Delete('me/avatar')
  @ApiOperation({ summary: 'Remove your picture' })
  removeAvatar(@Claims() claims: AccessTokenClaims): Promise<CurrentUser> {
    return this.auth.removeAvatar(claims.sub);
  }

  @Post('me/password')
  @RefuseApiKey()
  @HttpCode(204)
  @RateLimit(CREDENTIAL_RATE_LIMIT)
  @ApiOperation({ summary: 'Change your own password, ending every other session' })
  changePassword(
    @Claims() claims: AccessTokenClaims,
    @Body(new ZodBody(passwordChangeSchema)) body: PasswordChange,
  ): Promise<void> {
    return this.auth.changePassword(claims.sub, claims.sid, body);
  }

  // The refresh token never goes in the body, so JavaScript cannot reach it.
  private respondWithSession(result: AuthResult, response: Response): SessionResponse {
    setRefreshCookie(response, result.session.refreshToken, this.env.PUBLIC_URL);
    setAssetCookie(
      response,
      this.tokens.signAssetToken({
        sub: result.user.id,
        sid: result.session.familyId,
        gr: result.user.globalRole,
      }),
      this.env.PUBLIC_URL,
    );

    return {
      accessToken: result.session.accessToken,
      expiresInSeconds: result.session.expiresInSeconds,
      user: result.user,
    };
  }

  private origin(): string {
    return this.env.PUBLIC_URL.replace(/\/+$/, '');
  }

  private signInRefusedUrl(error: unknown): string {
    const reason = error instanceof OidcRefused ? error.reason : 'unavailable';
    return `${this.origin()}/login?oidc=${reason}`;
  }

  private readRefreshToken(request: Request): string | undefined {
    const value: unknown = request.cookies?.[REFRESH_COOKIE_NAME];
    return typeof value === 'string' && value.length > 0 ? value : undefined;
  }
}

// A token of the wrong shape gets the same answer as a revoked one.
const parseInviteToken = (value: string): string => {
  const parsed = inviteTokenSchema.safeParse(value);
  if (!parsed.success) throw new InviteNotFoundError();
  return parsed.data;
};
