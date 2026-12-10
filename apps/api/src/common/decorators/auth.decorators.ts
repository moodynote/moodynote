import type { GlobalRole } from '@moodynote/shared-types';
import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { AccessTokenClaims, ServiceTokenClaims } from '../../modules/auth/token.service';

export const IS_PUBLIC_KEY = 'moodynote:isPublic';
export const REQUIRED_GLOBAL_ROLE_KEY = 'moodynote:requiredGlobalRole';
export const ALLOWS_ASSET_COOKIE_KEY = 'moodynote:allowsAssetCookie';

export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

/** Only on a GET that reads: the cookie authenticates, and role checks still apply. */
export const AllowAssetCookie = () => SetMetadata(ALLOWS_ASSET_COOKIE_KEY, true);

export const REFUSES_API_KEY_KEY = 'moodynote:refusesApiKey';

/** For the routes that guard the account, so a leaked API key can still be revoked by its owner. */
export const RefuseApiKey = () => SetMetadata(REFUSES_API_KEY_KEY, true);

export const RequireGlobalRole = (role: GlobalRole) => SetMetadata(REQUIRED_GLOBAL_ROLE_KEY, role);

export type AuthenticatedRequest = Request & { user?: AccessTokenClaims };

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AccessTokenClaims => {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.user) {
      throw new Error('@CurrentUser() used on a route that is not behind the access token guard');
    }
    return request.user;
  },
);

export const SERVICE_ONLY_KEY = 'moodynote:serviceOnly';

export const ServiceOnly = () => SetMetadata(SERVICE_ONLY_KEY, true);

export type ServiceRequest = Request & { service?: ServiceTokenClaims };
