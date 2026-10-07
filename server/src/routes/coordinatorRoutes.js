import express from 'express';
import {
  addAdvisor,
  assignAdvisorToStudent,
  removeAdvisor
} from '../controllers/coordinatorController.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';
import requireCoordinator from '../middleware/requireCoordinator.js';

const router = express.Router();

router.use(requireAuthenticated, requireCoordinator);
router.post('/advisors', addAdvisor);
router.delete('/advisors', removeAdvisor);
router.put('/advisor-assignments', assignAdvisorToStudent);

export default router;
