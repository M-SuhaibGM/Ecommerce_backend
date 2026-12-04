import { Request, Response, NextFunction } from 'express';
import { HttpError } from '../utils/http-error';

export const notFound = (req: Request, res: Response) => {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.originalUrl}` });
};

export const errorHandler = (
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction
) => {
  console.error('[ERROR]', err.message);
  const prismaCode =
    'code' in err && typeof err.code === 'string' ? err.code : undefined;
  const status =
    err instanceof HttpError
      ? err.statusCode
      : prismaCode === 'P2002'
        ? 409
        : prismaCode === 'P2025'
          ? 404
          : 500;
  const message =
    status < 500 ? err.message : 'Internal server error';

  res.status(status).json({
    error: message,
    message:
      process.env.NODE_ENV === 'development' && status >= 500
        ? err.message
        : undefined,
  });
};