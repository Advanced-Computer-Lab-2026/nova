import express from 'express';
import {
  createAcademicTerm,
  listAcademicTerms,
  updateAcademicTerm
} from '../controllers/academicTermController.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';
import requireAdministrator from '../middleware/requireAdministrator.js';

const router = express.Router();

router.get('/', requireAuthenticated, requireAdministrator, listAcademicTerms);
router.post('/', requireAuthenticated, requireAdministrator, createAcademicTerm);
router.patch('/:id', requireAuthenticated, requireAdministrator, updateAcademicTerm);

export default router;
