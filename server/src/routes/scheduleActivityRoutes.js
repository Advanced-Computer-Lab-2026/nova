import express from 'express';
import requireAuthenticated from '../middleware/requireAuthenticated.js';
import { exportScheduleActivity, listScheduleActivity, processAdvisingSchedule, reopenAdvisingSchedule } from '../controllers/scheduleActivityController.js';

const router = express.Router();
router.use(requireAuthenticated);
router.get('/', listScheduleActivity);
router.get('/export', exportScheduleActivity); // req 126
router.post('/:scheduleId/process', processAdvisingSchedule);
router.post('/:scheduleId/reopen', reopenAdvisingSchedule);
export default router;
