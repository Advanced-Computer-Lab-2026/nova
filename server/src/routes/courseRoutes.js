import express from 'express';
import { createCourse } from '../controllers/courseController.js';
import requireAdministrator from '../middleware/requireAdministrator.js';

const router = express.Router();

router.post('/', requireAdministrator, createCourse);

export default router;
