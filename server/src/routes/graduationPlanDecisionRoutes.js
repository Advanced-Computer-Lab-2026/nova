import express from 'express';
import { decideGraduationPlan, getMyAcceptedGraduationPlan } from '../controllers/graduationPlanDecisionController.js';
import Role from '../data/enums/role.enum.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';
import requireRole from '../middleware/requireRole.js';

// Req 113 / 114. Mounted on /api/graduation-plans BEFORE Ahmed's graduation-plan router, so
// "/me" is not caught by his "GET /:id". Only these two paths are handled here; everything else
// falls through to his router unchanged.
const router = express.Router();

router.get('/me', requireAuthenticated, requireRole(Role.ADVISING_STUDENT), getMyAcceptedGraduationPlan); // req 114
router.patch('/:id/decision', requireAuthenticated, requireRole(Role.COORDINATOR), decideGraduationPlan); // req 113

export default router;
