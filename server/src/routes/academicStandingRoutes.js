import express from 'express';
import { recordAcademicStanding } from '../controllers/academicStandingController.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';
import requireRole from '../middleware/requireRole.js';
import Role from '../data/enums/role.enum.js';

const router = express.Router();
router.use(requireAuthenticated, requireRole(Role.ADMINISTRATOR));
router.post('/', recordAcademicStanding);
export default router;
