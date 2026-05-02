import { Request, Response, NextFunction } from 'express';
import { Log } from '../../../logging_middleware';
import { AppError } from '../utils/AppError';
import { env } from '../config/env';

export const errorHandler = (
  err: any,
  req: Request,
  res: Response,
  next: NextFunction
) => {
  let error = { ...err };
  error.message = err.message;

  Log('backend', 'error', 'middleware', `${err.name}: ${err.message}`);

  if (err.name === 'CastError') {
    error = new AppError('Resource not found', 404);
  }

  if (err.code === 11000) {
    error = new AppError('Duplicate field value entered', 400);
  }

  if (err.name === 'ValidationError') {
    const message = Object.values(err.errors).map((v: any) => v.message).join(', ');
    error = new AppError(message, 400);
  }

  const statusCode = error.statusCode || 500;

  res.status(statusCode).json({
    success: false,
    error: {
      message: error.message || 'Server Error',
      ...(env.NODE_ENV === 'development' && { stack: err.stack }),
    },
  });
};
