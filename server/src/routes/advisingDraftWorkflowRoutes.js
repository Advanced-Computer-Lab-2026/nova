import express from 'express';
import {
  getScheduleValidation,
  listDrafts,
  markScheduleReady,
  saveDraft
} from '../controllers/advisingDraftWorkflowController.js';
import requireAdvisorOrCoordinator from '../middleware/requireAdvisorOrCoordinator.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';

const router = express.Router();

// Mounted at /api/schedules, next to the other schedule routes. Advisors and Coordinators only.
router.use(requireAuthenticated, requireAdvisorOrCoordinator);

router.get('/drafts', listDrafts); // req 74: drafts to continue editing
router.post('/students/:studentId/:scheduleId/save', saveDraft); // req 74
router.get('/students/:studentId/:scheduleId/validation', getScheduleValidation); // req 79
router.post('/students/:studentId/:scheduleId/ready', markScheduleReady); // req 80

export default router;
