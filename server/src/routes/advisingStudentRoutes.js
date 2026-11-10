import express from 'express';
import { getAssignedAdvisor, getMandatoryCourseCandidates } from '../controllers/advisingStudentController.js';
import { getMyWallet } from '../controllers/walletController.js';
import requireAdvisingStudent from '../middleware/requireAdvisingStudent.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';

const router = express.Router();

router.get('/:studentId/mandatory-course-candidates', requireAuthenticated, getMandatoryCourseCandidates);
router.use(requireAuthenticated, requireAdvisingStudent);
router.get('/me/advisor', getAssignedAdvisor);
router.get('/me/wallet', getMyWallet);

export default router;
