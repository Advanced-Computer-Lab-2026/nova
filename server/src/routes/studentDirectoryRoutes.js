import express from 'express';
import {
  getStudentById,
  getStudentFilterOptions,
  getStudents
} from '../controllers/studentDirectoryController.js';
import Role from '../data/enums/role.enum.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';
import requireRole from '../middleware/requireRole.js';

const router = express.Router();

router.use(requireAuthenticated, requireRole(Role.COORDINATOR, Role.ADMINISTRATOR));

// Req 6, with req 7 (?search=) and req 8 (filters) as query parameters.
router.get('/', getStudents);
router.get('/filter-options', getStudentFilterOptions); // req 8
// Must stay after /filter-options, or Express would read "filter-options" as an :id.
router.get('/:id', getStudentById); // req 9

export default router;
