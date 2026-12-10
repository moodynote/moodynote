import type { NextFunction, Request, Response } from 'express';
import { isIP } from 'node:net';

export const clientAddressFrom =
  (header: string) =>
  (request: Request, _: Response, next: NextFunction): void => {
    const headerValue = request.headers[header.toLowerCase()];
    const firstAddress = (Array.isArray(headerValue) ? headerValue[0] : headerValue)
      ?.split(',')[0]
      ?.trim();
    if (firstAddress !== undefined && isIP(firstAddress) !== 0) {
      // Express defines ip as a getter, so an own property is needed to shadow it.
      Object.defineProperty(request, 'ip', {
        value: firstAddress,
        configurable: true,
        enumerable: true,
      });
    }
    next();
  };
