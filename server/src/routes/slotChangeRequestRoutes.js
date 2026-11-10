import express from 'express';
import {
  createSlotChangeRequest,
  getMyRequestOptions,
  listMySlotChangeRequests,
  withdrawMySlotChangeRequest
} from '../controllers/slotChangeRequestController.js';
import requireAdvisingStudent from '../middleware/requireAdvisingStudent.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';

const router = express.Router();

router.use(requireAuthenticated);

// Advising students (fixed paths stay above "/:id").
router.get('/me/options', requireAdvisingStudent, getMyRequestOptions); // req 40 (form data)
router.get('/me', requireAdvisingStudent, listMySlotChangeRequests); // req 41
router.post('/', requireAdvisingStudent, createSlotChangeRequest); // req 40
router.patch('/:id/withdraw', requireAdvisingStudent, withdrawMySlotChangeRequest); // req 42

export default router;
