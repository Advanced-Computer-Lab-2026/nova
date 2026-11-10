import express from 'express';
import {
  createSlotChangeRequest,
  decideSlotChangeRequest,
  getMyRequestOptions,
  getSlotChangeAlternatives,
  getSlotChangeFilterOptions,
  getSlotChangeRequest,
  listMySlotChangeRequests,
  listSlotChangeRequests,
  withdrawMySlotChangeRequest
} from '../controllers/slotChangeRequestController.js';
import requireAdvisingStudent from '../middleware/requireAdvisingStudent.js';
import requireAdvisorOrCoordinator from '../middleware/requireAdvisorOrCoordinator.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';

const router = express.Router();

router.use(requireAuthenticated);

// Advising students (fixed paths stay above "/:id").
router.get('/me/options', requireAdvisingStudent, getMyRequestOptions); // req 40 (form data)
router.get('/me', requireAdvisingStudent, listMySlotChangeRequests); // req 41
router.post('/', requireAdvisingStudent, createSlotChangeRequest); // req 40
router.patch('/:id/withdraw', requireAdvisingStudent, withdrawMySlotChangeRequest); // req 42

// Advisors and Coordinators.
router.get('/filter-options', requireAdvisorOrCoordinator, getSlotChangeFilterOptions); // req 45
router.get('/', requireAdvisorOrCoordinator, listSlotChangeRequests); // reqs 43, 44, 45
router.get('/:id', requireAdvisorOrCoordinator, getSlotChangeRequest); // req 46
router.get('/:id/alternatives', requireAdvisorOrCoordinator, getSlotChangeAlternatives); // req 47
router.post('/:id/decision', requireAdvisorOrCoordinator, decideSlotChangeRequest); // req 48

export default router;
