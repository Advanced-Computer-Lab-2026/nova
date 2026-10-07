import express from 'express';
import { createScheduleTemplate, updateScheduleTemplate } from '../controllers/scheduleTemplateController.js';
import { assignStudentToTemplate } from '../controllers/studentScheduleController.js';
import { getEligibleGroups } from '../controllers/scheduleSwapController.js';
import requireCoordinator from '../middleware/requireCoordinator.js';
import requireNormalStudent from '../middleware/requireNormalStudent.js';

const router = express.Router();

router.post('/coordinator/schedule-templates', requireCoordinator, createScheduleTemplate); // req 28
router.put('/coordinator/schedule-templates/:id', requireCoordinator, updateScheduleTemplate); // req 29
router.put('/coordinator/students/:studentId/schedule', requireCoordinator, assignStudentToTemplate); // req 30
router.get('/student/schedule/eligible-groups', requireNormalStudent, getEligibleGroups); // req 34

export default router;
