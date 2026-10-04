import express from 'express';
import { getAssignedAdvisor } from '../controllers/advisingStudentController.js';
import requireAdvisingStudent from '../middleware/requireAdvisingStudent.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';

const router = express.Router();

router.use(requireAuthenticated, requireAdvisingStudent);
router.get('/me/advisor', getAssignedAdvisor);

export default router;
