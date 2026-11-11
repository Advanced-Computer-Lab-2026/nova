import express from 'express';
import { getPendingWork } from '../controllers/pendingWorkController.js';
import {
  addAdvisor,
  assignAdvisorToStudent,
  lookupAdvisor,
  removeAdvisor
} from '../controllers/coordinatorController.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';
import requireCoordinator from '../middleware/requireCoordinator.js';

const router = express.Router();

router.use(requireAuthenticated, requireCoordinator);
router.get('/pending-work', getPendingWork);
router.get('/advisors/lookup', lookupAdvisor);
router.post('/advisors', addAdvisor);
router.delete('/advisors', removeAdvisor);
router.put('/advisor-assignments', assignAdvisorToStudent);

export default router;
