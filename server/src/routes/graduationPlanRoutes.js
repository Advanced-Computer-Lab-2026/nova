import express from 'express';
import {
  checkGraduationPlan,
  createGraduationPlan,
  getGraduationPlan,
  getPlanningData
} from '../controllers/graduationPlanController.js';
import requireAdvisor from '../middleware/requireAdvisor.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';

const router = express.Router();

router.use(requireAuthenticated);

// Req 103: plan a student's remaining courses.
router.get('/planning/:studentIdentifier', requireAdvisor, getPlanningData);
router.post('/check', requireAdvisor, checkGraduationPlan);
router.post('/', requireAdvisor, createGraduationPlan);
router.get('/:id', requireAdvisor, getGraduationPlan);

export default router;
