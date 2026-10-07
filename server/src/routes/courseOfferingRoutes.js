import express from 'express';
import {
  createCourseOffering,
  getCourseOfferingFormOptions
} from '../controllers/courseOfferingController.js';
import requireAdministrator from '../middleware/requireAdministrator.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';

const router = express.Router();

router.use(requireAuthenticated, requireAdministrator);
router.get('/form-options', getCourseOfferingFormOptions);
router.post('/', createCourseOffering);

export default router;
