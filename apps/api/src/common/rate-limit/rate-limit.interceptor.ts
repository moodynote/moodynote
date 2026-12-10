import {
  Injectable,
  Logger,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { tap, type Observable } from 'rxjs';
import { InvalidCredentialsError } from '../errors/app-error';
import { accountBucket } from './rate-limit.bucket';
import { policyFor } from './rate-limit.decorator';
import { RateLimitService } from './rate-limit.service';

@Injectable()
export class RateLimitInterceptor implements NestInterceptor {
  private readonly logger = new Logger(RateLimitInterceptor.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly limiter: RateLimitService,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const accountRule = policyFor(this.reflector, context)?.account;
    if (accountRule === undefined) return next.handle();

    const bucket = accountBucket(context.switchToHttp().getRequest<Request>());
    if (bucket === null) return next.handle();

    return next.handle().pipe(
      tap({
        next: () => this.logIfRejected(this.limiter.forgive(bucket)),
        error: (thrown: unknown) => {
          if (thrown instanceof InvalidCredentialsError) {
            this.logIfRejected(this.limiter.penalise(bucket, accountRule));
          }
        },
      }),
    );
  }

  private logIfRejected(work: Promise<void>): void {
    work.catch((error: unknown) => {
      this.logger.error({ err: error }, 'Could not record a sign-in attempt against its account');
    });
  }
}
