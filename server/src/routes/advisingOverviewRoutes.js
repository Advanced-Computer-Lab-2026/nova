import express from 'express';
import {
  getAdvisingOverview,
  getBachelorProject,
  removeBachelorProject,
  setBachelorProject
} from '../controllers/advisingOverviewController.js';
import Role from '../data/enums/role.enum.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';
import requireRole from '../middleware/requireRole.js';

const router = express.Router();

// Req 59: Advisors, Coordinators and Administrators only. Everyone else gets 403.
router.use(requireAuthenticated, requireRole(Role.ADVISOR, Role.COORDINATOR, Role.ADMINISTRATOR));

router.get('/:id', getAdvisingOverview); // req 59

// Req 60: the bachelor project on the student's draft schedule. Reading follows the overview;
// changing it is for Advisors (their assigned students) and Coordinators only.
const advisorOrCoordinator = requireRole(Role.ADVISOR, Role.COORDINATOR);
router.get('/:id/bachelor-project', getBachelorProject);
router.put('/:id/bachelor-project', advisorOrCoordinator, setBachelorProject);
router.delete('/:id/bachelor-project', advisorOrCoordinator, removeBachelorProject);

export default router;
