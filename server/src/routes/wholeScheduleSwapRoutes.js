import express from 'express';
import {
  completeSwapRequest,
  createSwapRequest,
  listMySwapRequests,
  listOpenSwapRequests,
  withdrawSwapRequest
} from '../controllers/wholeScheduleSwapController.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';
import requireNormalStudent from '../middleware/requireNormalStudent.js';

const router = express.Router();

// Mounted at /api/student/schedule/swap-requests. Normal students only.
router.use(requireAuthenticated, requireNormalStudent);

router.post('/', createSwapRequest); // req 35
router.get('/open', listOpenSwapRequests); // req 36 (fixed path stays above "/:id")
router.get('/', listMySwapRequests); // req 38
router.post('/:id/complete', completeSwapRequest); // req 37
router.patch('/:id/withdraw', withdrawSwapRequest); // req 39

export default router;
