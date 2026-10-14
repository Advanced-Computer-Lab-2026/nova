import express from 'express';
import {
  createScheduleTemplate,
  getScheduleTemplate,
  getTemplateFormOptions,
  listScheduleTemplates,
  listTemplateOfferings,
  updateScheduleTemplate
} from '../controllers/scheduleTemplateController.js';
import { assignStudentToTemplate, listAssignableStudents } from '../controllers/studentScheduleController.js';
import { getEligibleGroups } from '../controllers/scheduleSwapController.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';
import requireCoordinator from '../middleware/requireCoordinator.js';
import requireNormalStudent from '../middleware/requireNormalStudent.js';

const router = express.Router();

// requireAuthenticated is applied per route (not router.use) because this router is mounted on
// "/api", and a router-wide check would also block unrelated routes mounted after it.
const coordinatorOnly = [requireAuthenticated, requireCoordinator];

// Reading helpers for the coordinator pages. Fixed paths must stay above "/:id".
router.get('/coordinator/schedule-templates/form-options', coordinatorOnly, getTemplateFormOptions);
router.get('/coordinator/schedule-templates/offerings', coordinatorOnly, listTemplateOfferings);
router.get('/coordinator/schedule-templates', coordinatorOnly, listScheduleTemplates);
router.get('/coordinator/schedule-templates/:id', coordinatorOnly, getScheduleTemplate);
router.get('/coordinator/schedule-students', coordinatorOnly, listAssignableStudents);

router.post('/coordinator/schedule-templates', coordinatorOnly, createScheduleTemplate); // req 28
router.put('/coordinator/schedule-templates/:id', coordinatorOnly, updateScheduleTemplate); // req 29
router.put('/coordinator/students/:studentId/schedule', coordinatorOnly, assignStudentToTemplate); // req 30
router.get('/student/schedule/eligible-groups', [requireAuthenticated, requireNormalStudent], getEligibleGroups); // req 34

export default router;
