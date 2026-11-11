import express from 'express';
import {
  createExitExamRequest,
  decideExitExamRequest,
  getMyExitExams,
  getStudentExitExams,
  listExitExamRequests
} from '../controllers/exitExamController.js';
import Role from '../data/enums/role.enum.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';
import requireRole from '../middleware/requireRole.js';

const router = express.Router();

router.use(requireAuthenticated);

// Req 115: the logged-in advising student's own requests (no student id in the URL).
router.get('/me', requireRole(Role.ADVISING_STUDENT), getMyExitExams);

// Req 109: the Coordinator's list of requests (pending first) and the decision.
router.get('/', requireRole(Role.COORDINATOR), listExitExamRequests);
router.patch('/:id/decision', requireRole(Role.COORDINATOR), decideExitExamRequest);

// Req 108: read by the advising-overview viewers; only Advisors may create a request.
router.get(
  '/students/:id',
  requireRole(Role.ADVISOR, Role.COORDINATOR, Role.ADMINISTRATOR),
  getStudentExitExams
);
router.post('/', requireRole(Role.ADVISOR), createExitExamRequest);

export default router;
