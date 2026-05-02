import { Request, Response, NextFunction } from 'express';
import { buildMaintenanceSchedule } from '../services/scheduler.service';
import { AppError } from '../utils/AppError';
import { Log } from '../../../logging_middleware';

export const getMaintenanceSchedule = async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  try {
    const schedule = await buildMaintenanceSchedule();
    Log('backend', 'info', 'controller', `Schedule built: ${schedule.length} depots`);
    res.status(200).json({ success: true, data: schedule });
  } catch (err: any) {
    Log('backend', 'error', 'controller', `Schedule build failed: ${err.message}`);
    next(new AppError(err.message || 'Failed to build maintenance schedule', 502));
  }
};
