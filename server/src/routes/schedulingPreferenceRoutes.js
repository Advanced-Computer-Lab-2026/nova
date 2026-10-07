import express from 'express';
import {
  getMyPreferences,
  getStudentPreferences,
  saveMyPreferences
} from '../controllers/schedulingPreferenceController.js';
import requireAdvisingStudent from '../middleware/requireAdvisingStudent.js';
import requireAdvisorOrCoordinator from '../middleware/requireAdvisorOrCoordinator.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';

const router = express.Router();

router.use(requireAuthenticated);
router.get('/me', requireAdvisingStudent, getMyPreferences);
router.put('/me', requireAdvisingStudent, saveMyPreferences);
router.get('/students/:studentId', requireAdvisorOrCoordinator, getStudentPreferences);

export default router;
