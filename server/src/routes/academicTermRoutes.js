import express from 'express';
import { createAcademicTerm } from '../controllers/academicTermController.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';
import requireAdministrator from '../middleware/requireAdministrator.js';

const router = express.Router();

router.post('/', requireAuthenticated, requireAdministrator, createAcademicTerm);

export default router;
