import express from 'express';
import requireAuthenticated from '../middleware/requireAuthenticated.js';
import { listMyNotifications, markMyNotificationRead } from '../controllers/notificationController.js';

const router = express.Router();
router.use(requireAuthenticated);
router.get('/', listMyNotifications);
router.patch('/:notificationId/read', markMyNotificationRead);

export default router;
