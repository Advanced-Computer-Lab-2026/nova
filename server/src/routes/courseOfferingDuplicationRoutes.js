import express from 'express';
import { duplicateCourseOfferings } from '../controllers/courseOfferingDuplicationController.js';
import requireAdministrator from '../middleware/requireAdministrator.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';

const router = express.Router();

// Req 24: POST /api/course-offerings/duplicate
router.post('/duplicate', requireAuthenticated, requireAdministrator, duplicateCourseOfferings);

export default router;
