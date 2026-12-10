import { SetMetadata, type ExecutionContext } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';

export const RATE_LIMIT_KEY = 'moodynote:rateLimit';

export type RateLimitRule = {
  limit: number;
  windowSeconds: number;
};

export type RateLimitPolicy = {
  address: RateLimitRule;
  // Unknown accounts spend it like real ones, so a lockout does not reveal who is registered.
  account?: RateLimitRule;
};

export const RateLimit = (policy: RateLimitPolicy) => SetMetadata(RATE_LIMIT_KEY, policy);

export const policyFor = (
  reflector: Reflector,
  context: ExecutionContext,
): RateLimitPolicy | undefined =>
  reflector.getAllAndOverride<RateLimitPolicy | undefined>(RATE_LIMIT_KEY, [
    context.getHandler(),
    context.getClass(),
  ]);
