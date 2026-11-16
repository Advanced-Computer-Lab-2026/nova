import express from 'express';
import { getAssignedAdvisor, getMandatoryCourseCandidates } from '../controllers/advisingStudentController.js';
import { getMyWallet } from '../controllers/walletController.js';
import requireAdvisingStudent from '../middleware/requireAdvisingStudent.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';
import requireAdvisorOrCoordinator from '../middleware/requireAdvisorOrCoordinator.js';
import { getMandatorySelection, selectMandatoryCourses, requestMandatoryRemoval } from '../controllers/mandatorySelectionController.js';

const router = express.Router();
router.get('/:id/mandatory-selection', requireAuthenticated, requireAdvisorOrCoordinator, getMandatorySelection);
router.post('/:id/mandatory-selection', requireAuthenticated, requireAdvisorOrCoordinator, selectMandatoryCourses);
router.post('/:id/mandatory-removal-requests', requireAuthenticated, requireAdvisorOrCoordinator, requestMandatoryRemoval);

router.get('/me/advisor', requireAuthenticated, requireAdvisingStudent, getAssignedAdvisor);
router.get('/me/wallet', requireAuthenticated, requireAdvisingStudent, getMyWallet);
router.get('/:id/mandatory-course-candidates', requireAuthenticated, requireAdvisorOrCoordinator, getMandatoryCourseCandidates);

export default router;
