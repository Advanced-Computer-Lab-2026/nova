import express from 'express';
import {
  getAdvisingStudentById,
  getAdvisingStudentFilters,
  getAdvisingStudents
} from '../controllers/advisorController.js';
import requireAdvisor from '../middleware/requireAdvisor.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';

const router = express.Router();

router.use(requireAuthenticated, requireAdvisor);
router.get('/students', getAdvisingStudents);
router.get('/students/filters', getAdvisingStudentFilters);
router.get('/students/:id', getAdvisingStudentById);

export default router;
