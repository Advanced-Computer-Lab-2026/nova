import express from 'express';
import { getStudents } from '../controllers/studentDirectoryController.js';
import Role from '../data/enums/role.enum.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';
import requireRole from '../middleware/requireRole.js';

const router = express.Router();

router.use(requireAuthenticated, requireRole(Role.COORDINATOR, Role.ADMINISTRATOR));

// Req 6. Req 7 (search) and req 8 (filters) will be added as query parameters on this route.
router.get('/', getStudents);

export default router;
