import express from 'express';
import {
  addCourseOfferingSlot,
  createCourseOffering,
  getCourseOffering,
  getCourseOfferingFormOptions,
  listCourseOfferings,
  updateCourseOffering,
  updateCourseOfferingSlot
} from '../controllers/courseOfferingController.js';
import requireAdministrator from '../middleware/requireAdministrator.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';

const router = express.Router();

router.use(requireAuthenticated, requireAdministrator);

router.get('/form-options', getCourseOfferingFormOptions);
router.get('/', listCourseOfferings);
router.get('/:id', getCourseOffering);
router.post('/', createCourseOffering);
router.patch('/:id', updateCourseOffering);
router.post('/:id/slots', addCourseOfferingSlot);
router.patch('/:id/slots/:slotId', updateCourseOfferingSlot);

export default router;
