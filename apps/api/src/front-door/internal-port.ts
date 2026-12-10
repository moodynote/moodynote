import type { NextFunction, Request, Response } from 'express';

export const onlyOnInternalPort =
  (internalPort: number) =>
  (request: Request, response: Response, next: NextFunction): void => {
    if (request.socket.localPort === internalPort) {
      next();
      return;
    }
    // The same answer as an unknown route, so the public port does not reveal these routes.
    response.status(404).json({ error: { code: 'NOT_FOUND', message: 'Unknown route' } });
  };
