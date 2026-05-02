import { Request, Response, NextFunction } from 'express';
import { healthService } from '../services/health.service';

export const getHealthStatus = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const status = await healthService.checkStatus();
    res.status(200).json({
      success: true,
      data: status,
    });
  } catch (error) {
    next(error);
  }
};
