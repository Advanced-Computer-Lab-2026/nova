import express from 'express';
import requireAuthenticated from '../middleware/requireAuthenticated.js';
import { connectGoogleCalendar, disconnectGoogleCalendar, getCalendarStatus, googleCalendarCallback, syncProcessedSchedule } from '../controllers/calendarController.js';

const router = express.Router();
router.get('/google/callback', googleCalendarCallback);
router.use(requireAuthenticated);
router.get('/status', getCalendarStatus);
router.post('/google/connect', connectGoogleCalendar);
router.post('/sync', syncProcessedSchedule);
router.delete('/google', disconnectGoogleCalendar);
export default router;
