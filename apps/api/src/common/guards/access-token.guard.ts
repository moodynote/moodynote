import { API_KEY_PREFIX } from '@moodynote/shared-types';
import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  ApiKeyNotAllowedError,
  ApiKeyScopeInsufficientError,
  AuthenticationRequiredError,
  TokenInvalidError,
} from '../errors/app-error';
import { setRequestUser } from '../request-context';
import { ASSET_COOKIE_NAME } from '../../modules/auth/asset-cookie';
import { ApiKeyService } from '../../modules/auth/api-key.service';
import { TokenService } from '../../modules/auth/token.service';
import {
  ALLOWS_ASSET_COOKIE_KEY,
  IS_PUBLIC_KEY,
  REFUSES_API_KEY_KEY,
  SERVICE_ONLY_KEY,
  type AuthenticatedRequest,
  type ServiceRequest,
} from '../decorators/auth.decorators';

@Injectable()
export class AccessTokenGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    private readonly apiKeys: ApiKeyService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.hasFlag(context, IS_PUBLIC_KEY);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest & ServiceRequest>();
    const header = request.headers.authorization;
    const bearer = header?.startsWith('Bearer ') ? header.slice('Bearer '.length) : undefined;

    if (this.hasFlag(context, SERVICE_ONLY_KEY)) {
      if (bearer === undefined) throw new AuthenticationRequiredError();
      request.service = this.tokens.verifyServiceToken(bearer);
      return true;
    }

    if (bearer?.startsWith(API_KEY_PREFIX) === true) {
      if (this.hasFlag(context, REFUSES_API_KEY_KEY)) throw new ApiKeyNotAllowedError();
      const holder = await this.apiKeys.authenticate(bearer);
      if (holder === null) throw new TokenInvalidError();
      if (holder.scope === 'read' && request.method !== 'GET' && request.method !== 'HEAD') {
        throw new ApiKeyScopeInsufficientError();
      }
      request.user = { sub: holder.userId, sid: `key:${holder.keyId}`, gr: holder.globalRole };
      setRequestUser(holder.userId);
      return true;
    }

    if (bearer !== undefined) {
      request.user = this.tokens.verifyAccessToken(bearer);
      setRequestUser(request.user.sub);
      return true;
    }

    // The header wins over the cookie, which may be a stale one of another person in this browser.
    const cookie = this.readAssetCookie(context, request);
    if (cookie === undefined) throw new AuthenticationRequiredError();

    request.user = this.tokens.verifyAssetToken(cookie);
    setRequestUser(request.user.sub);
    return true;
  }

  private hasFlag(context: ExecutionContext, key: string): boolean {
    return (
      this.reflector.getAllAndOverride<boolean>(key, [context.getHandler(), context.getClass()]) ===
      true
    );
  }

  // Checked per route: the browser sends the cookie unasked, so a page on another site can use it.
  private readAssetCookie(
    context: ExecutionContext,
    request: AuthenticatedRequest,
  ): string | undefined {
    if (!this.hasFlag(context, ALLOWS_ASSET_COOKIE_KEY)) return undefined;

    const value: unknown = request.cookies?.[ASSET_COOKIE_NAME];
    return typeof value === 'string' && value.length > 0 ? value : undefined;
  }
}
