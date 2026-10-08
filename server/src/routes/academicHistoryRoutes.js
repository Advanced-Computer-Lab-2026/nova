import express from 'express';
import { getAcademicHistory } from '../controllers/academicHistoryController.js';
import Role from '../data/enums/role.enum.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';
import requireRole from '../middleware/requireRole.js';

const router = express.Router();

// An Advising Student sees only their own record (no id in the URL).
const requireAdvisingStudent = requireRole(Role.ADVISING_STUDENT);
// Advisors and Coordinators may view any advising student. Everyone else gets 403.
const requireAdvisorOrCoordinator = requireRole(Role.ADVISOR, Role.COORDINATOR);

router.use(requireAuthenticated);

router.get('/me', requireAdvisingStudent, getAcademicHistory); // req 54
router.get('/students/:id', requireAdvisorOrCoordinator, getAcademicHistory); // req 54

export default router;
