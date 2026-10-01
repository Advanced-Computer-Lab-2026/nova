import express from 'express';
import { addAdvisor, removeAdvisor } from '../controllers/coordinatorController.js';
import requireCoordinator from '../middleware/requireCoordinator.js';

const router = express.Router();

router.post('/advisors', requireCoordinator, addAdvisor);
router.delete('/advisors', requireCoordinator, removeAdvisor);

export default router;
