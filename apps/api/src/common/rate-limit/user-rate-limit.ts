import { Injectable, SetMetadata, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { RateLimitedError } from '../errors/app-error';
import type { RateLimitRule } from './rate-limit.decorator';
import { RateLimitService } from './rate-limit.service';

export const USER_RATE_LIMIT_KEY = 'moodynote:userRateLimit';

export const UserRateLimit = (rule: RateLimitRule) => SetMetadata(USER_RATE_LIMIT_KEY, rule);

export const userBucket = (request: Request): string | null => {
  const user = (request as Request & { user?: { sub?: unknown } }).user;
  if (typeof user?.sub !== 'string') return null;
  const route = (request.route as { path?: unknown } | undefined)?.path;
  const pattern = `${request.baseUrl}${typeof route === 'string' ? route : request.path}`;
  return `${request.method}:${pattern}:user:${user.sub}`;
};

@Injectable()
export class UserRateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly limiter: RateLimitService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const rule = this.reflector.getAllAndOverride<RateLimitRule | undefined>(USER_RATE_LIMIT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (rule === undefined) return true;

    const bucket = userBucket(context.switchToHttp().getRequest<Request>());
    // The guards before this one have already refused anyone not signed in.
    if (bucket === null) return true;

    const verdict = await this.limiter.hit(bucket, rule);
    if (!verdict.isAllowed) throw new RateLimitedError(verdict.retryAfterSeconds);
    return true;
  }
}
