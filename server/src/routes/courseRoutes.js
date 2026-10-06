import express from 'express';
import { createCourse, getCourses, getCourseById } from '../controllers/courseController.js';
import requireAdministrator from '../middleware/requireAdministrator.js';

const router = express.Router();

router.get('/', requireAdministrator, getCourses);
router.get('/:id', requireAdministrator, getCourseById);
router.post('/', requireAdministrator, createCourse);

export default router;
