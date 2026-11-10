import express from 'express';
import { getAdvisingOverview } from '../controllers/advisingOverviewController.js';
import Role from '../data/enums/role.enum.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';
import requireRole from '../middleware/requireRole.js';

const router = express.Router();

// Req 59: Advisors, Coordinators and Administrators only. Everyone else gets 403.
router.use(requireAuthenticated, requireRole(Role.ADVISOR, Role.COORDINATOR, Role.ADMINISTRATOR));

router.get('/:id', getAdvisingOverview); // req 59

export default router;
