import express from 'express';
import {
  checkGraduationPlan,
  deleteGraduationPlan,
  createGraduationPlan,
  getGraduationPlan,
  getPlanningData,
  getSubmittedPlanFilterOptions,
  listSubmittedGraduationPlans,
  listMyGraduationPlans,
  saveDraftGraduationPlan,
  submitGraduationPlan,
  updateGraduationPlan
} from '../controllers/graduationPlanController.js';
import requireAdvisor from '../middleware/requireAdvisor.js';
import requireRole from '../middleware/requireRole.js';
import Role from '../data/enums/role.enum.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';
import requireCoordinator from '../middleware/requireCoordinator.js';

const router = express.Router();

router.use(requireAuthenticated);

// Req 103: plan a student's remaining courses.
router.get('/planning/:studentIdentifier', requireAdvisor, getPlanningData);
router.post('/check', requireAdvisor, checkGraduationPlan);
router.post('/', requireAdvisor, createGraduationPlan);

// Req 106: save an unfinished plan as a private draft; list the Advisor's own plans.
router.post('/drafts', requireAdvisor, saveDraftGraduationPlan);
router.get('/mine', requireAdvisor, listMyGraduationPlans);

// Req 110: submitted plans (Advisor: own; Coordinator: all) and opening one.
const advisorOrCoordinator = requireRole(Role.ADVISOR, Role.COORDINATOR);
router.get('/submitted', advisorOrCoordinator, listSubmittedGraduationPlans);
// Req 111: filter choices for the Coordinator.
router.get('/submitted/filter-options', requireCoordinator, getSubmittedPlanFilterOptions);
router.get('/:id', advisorOrCoordinator, getGraduationPlan);

// Req 104: update an own draft.
router.patch('/:id', requireAdvisor, updateGraduationPlan);

// Req 105: delete an own draft.
router.delete('/:id', requireAdvisor, deleteGraduationPlan);

// Req 107: submit a finalized plan (read-only afterwards).
router.post('/:id/submit', requireAdvisor, submitGraduationPlan);

export default router;
