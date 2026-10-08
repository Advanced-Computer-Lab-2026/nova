import express from 'express';
import {
  listCourseOfferingsForTerm,
  getCourseOfferingById
} from '../controllers/courseOfferingViewController.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';
import requireAdministrator from '../middleware/requireAdministrator.js';

const router = express.Router();

router.get('/', requireAuthenticated, requireAdministrator, listCourseOfferingsForTerm);
router.get('/:id', requireAuthenticated, requireAdministrator, getCourseOfferingById);

export default router;
