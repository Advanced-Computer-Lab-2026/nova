import express from 'express';
import { updateAcademicTerm } from '../controllers/academicTermController.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';
import requireAdministrator from '../middleware/requireAdministrator.js';

const router = express.Router();

router.patch('/:id', requireAuthenticated, requireAdministrator, updateAcademicTerm);

export default router;
