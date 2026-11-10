import express from 'express';
import requireAuthenticated from '../middleware/requireAuthenticated.js';
import { listScheduleActivity } from '../controllers/scheduleActivityController.js';

const router = express.Router();
router.use(requireAuthenticated);
router.get('/', listScheduleActivity);
export default router;
