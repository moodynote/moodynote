import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { RateLimitedError } from '../errors/app-error';
import { accountBucket, addressBucket } from './rate-limit.bucket';
import { policyFor } from './rate-limit.decorator';
import { RateLimitService } from './rate-limit.service';

// The account limit counts failures, so it is only checked here and charged by the interceptor.
@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly limiter: RateLimitService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const policy = policyFor(this.reflector, context);
    if (!policy) return true;

    const request = context.switchToHttp().getRequest<Request>();

    const addressCheck = await this.limiter.hit(addressBucket(request), policy.address);
    if (!addressCheck.isAllowed) throw new RateLimitedError(addressCheck.retryAfterSeconds);

    const bucket = policy.account === undefined ? null : accountBucket(request);
    if (bucket === null || policy.account === undefined) return true;

    const accountCheck = await this.limiter.peek(bucket, policy.account);
    if (!accountCheck.isAllowed) throw new RateLimitedError(accountCheck.retryAfterSeconds);

    return true;
  }
}
