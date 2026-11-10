import express from 'express';
import { recordAcademicStanding } from '../controllers/academicStandingController.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';
import requireAdministrator from '../middleware/requireAdministrator.js';

const router = express.Router();
router.use(requireAuthenticated, requireAdministrator);
router.post('/', recordAcademicStanding);
export default router;
