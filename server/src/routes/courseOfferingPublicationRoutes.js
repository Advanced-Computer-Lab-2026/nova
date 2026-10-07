import express from 'express';
import {
  publishCourseOffering,
  unpublishCourseOffering
} from '../controllers/courseOfferingPublicationController.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';
import requireAdministrator from '../middleware/requireAdministrator.js';

const router = express.Router();

router.patch('/:id/publish', requireAuthenticated, requireAdministrator, publishCourseOffering);
router.patch(
  '/:id/unpublish',
  requireAuthenticated,
  requireAdministrator,
  unpublishCourseOffering
);

export default router;
