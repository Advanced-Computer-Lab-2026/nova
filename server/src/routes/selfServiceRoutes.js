import express from 'express';
import requireAuthenticated from '../middleware/requireAuthenticated.js';
import { getMyProfile, listMyNotifications, markNotificationRead } from '../controllers/selfServiceController.js';

const router = express.Router();
router.use(requireAuthenticated);
router.get('/me', getMyProfile);
router.get('/notifications', listMyNotifications);
router.patch('/notifications/:id/read', markNotificationRead);
export default router;
