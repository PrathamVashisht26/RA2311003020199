import { Request, Response, NextFunction } from 'express';
import { Log } from '../../../logging_middleware';

export const requestLogger = (req: Request, res: Response, next: NextFunction) => {
  const start = Date.now();

  res.on('finish', () => {
    const ms = Date.now() - start;
    const level = res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info';
    Log('backend', level, 'middleware', `${req.method} ${req.originalUrl} ${res.statusCode} ${ms}ms`);
  });

  next();
};
