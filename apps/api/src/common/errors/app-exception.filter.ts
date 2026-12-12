import type { ApiError, ErrorCode } from '@moodynote/shared-types';
import {
  Catch,
  HttpException,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import { ZodError } from 'zod';
import { isAppError } from './app-error';

type ResolvedError = {
  status: number;
  code: ErrorCode;
  message: string;
  details?: Record<string, unknown>;
  unexpected: boolean;
};

const ERROR_CODES_BY_STATUS: Partial<Record<number, ErrorCode>> = {
  400: 'VALIDATION_FAILED',
  401: 'AUTHENTICATION_REQUIRED',
  403: 'WORKSPACE_ROLE_INSUFFICIENT',
  404: 'ROUTE_NOT_FOUND',
  429: 'RATE_LIMITED',
};

@Catch()
export class AppExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(AppExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const context = host.switchToHttp();
    const request = context.getRequest<Request>();
    const response = context.getResponse<Response>();

    const resolved = this.resolve(exception);
    const correlationId = resolved.unexpected ? randomUUID() : undefined;

    if (resolved.unexpected) {
      this.logger.error(
        { correlationId, method: request.method, path: request.url, err: exception },
        'Unhandled exception',
      );
    }

    const body: ApiError = {
      error: {
        code: resolved.code,
        message: resolved.message,
        ...(resolved.details ? { details: resolved.details } : {}),
        ...(correlationId ? { correlationId } : {}),
      },
    };

    // Express json() keeps a content type already set by a route that answers in bytes.
    response.status(resolved.status).type('application/json').json(body);
  }

  private resolve(exception: unknown): ResolvedError {
    if (isAppError(exception)) {
      return {
        status: exception.status,
        code: exception.code,
        message: exception.message,
        ...(exception.details ? { details: exception.details } : {}),
        unexpected: false,
      };
    }

    if (exception instanceof ZodError) {
      return {
        status: 400,
        code: 'VALIDATION_FAILED',
        message: 'Request validation failed',
        details: {
          issues: exception.issues.map((issue) => ({
            path: issue.path.join('.'),
            message: issue.message,
            code: issue.code,
            ...('minimum' in issue ? { minimum: Number(issue.minimum) } : {}),
            ...('maximum' in issue ? { maximum: Number(issue.maximum) } : {}),
            ...('format' in issue ? { format: String(issue.format) } : {}),
            ...('origin' in issue ? { origin: String(issue.origin) } : {}),
          })),
        },
        unexpected: false,
      };
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      return {
        status,
        code: ERROR_CODES_BY_STATUS[status] ?? 'INTERNAL_ERROR',
        message: exception.message,
        unexpected: status >= 500,
      };
    }

    return {
      status: 500,
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred',
      unexpected: true,
    };
  }
}
