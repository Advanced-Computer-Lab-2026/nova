import express from 'express';
import { createCourseOffering } from '../controllers/courseOfferingController.js';
import requireAdministrator from '../middleware/requireAdministrator.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';

const router = express.Router();

router.use(requireAuthenticated, requireAdministrator);
router.post('/', createCourseOffering);

export default router;
