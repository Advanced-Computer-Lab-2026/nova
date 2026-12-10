import express from 'express';
import { deleteScenario, getPlanner, projectGrades, saveScenario } from '../controllers/gpaPlannerController.js';
import Role from '../data/enums/role.enum.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';
import requireRole from '../middleware/requireRole.js';

// Sprint 3, Feature 5: GPA target planner (students; planning only).
const router = express.Router();
router.use(requireAuthenticated, requireRole(Role.NORMAL_STUDENT, Role.ADVISING_STUDENT));

router.get('/', getPlanner);
router.post('/project', projectGrades);
router.post('/scenarios', saveScenario);
router.put('/scenarios/:id', saveScenario);
router.delete('/scenarios/:id', deleteScenario);

export default router;
