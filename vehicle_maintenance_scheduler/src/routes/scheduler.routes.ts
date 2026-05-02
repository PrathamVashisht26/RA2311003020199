import { Router } from 'express';
import { getMaintenanceSchedule } from '../controllers/scheduler.controller';

const router = Router();

router.get('/maintenance', getMaintenanceSchedule);

export default router;
