import express from 'express';
import { getAssignedAdvisor, getMandatoryCourseCandidates } from '../controllers/advisingStudentController.js';
import { getMyWallet } from '../controllers/walletController.js';
import requireAdvisingStudent from '../middleware/requireAdvisingStudent.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';
import requireAdvisorOrCoordinator from '../middleware/requireAdvisorOrCoordinator.js';

const router = express.Router();

router.get('/me/advisor', requireAuthenticated, requireAdvisingStudent, getAssignedAdvisor);
router.get('/me/wallet', requireAuthenticated, requireAdvisingStudent, getMyWallet);
router.get('/:id/mandatory-course-candidates', requireAuthenticated, requireAdvisorOrCoordinator, getMandatoryCourseCandidates);

export default router;
