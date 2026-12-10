import express from 'express';
import {
  bookSlot, cancelAppointment, deleteSlot, getBookingOptions, getStudentHistory, listAdvisorMeetings,
  listAllMeetings, listMyMeetings, listMySlots, markOutcome, publishSlots, rescheduleAppointment,
  saveNotes, updateSlot
} from '../controllers/appointmentController.js';
import Role from '../data/enums/role.enum.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';
import requireRole from '../middleware/requireRole.js';

// Extra feature: advising appointment booking (E1-E10).
const router = express.Router();
router.use(requireAuthenticated);

const advisor = requireRole(Role.ADVISOR);
const student = requireRole(Role.ADVISING_STUDENT);

router.get('/slots/mine', advisor, listMySlots);
router.post('/slots', advisor, publishSlots);
router.patch('/slots/:id', advisor, updateSlot);
router.delete('/slots/:id', advisor, deleteSlot);
router.get('/meetings/advisor', advisor, listAdvisorMeetings);
router.patch('/meetings/:id/outcome', advisor, markOutcome);
router.put('/meetings/:id/notes', advisor, saveNotes);

router.get('/booking', student, getBookingOptions);
router.post('/book', student, bookSlot);
router.get('/meetings/mine', student, listMyMeetings);
router.post('/meetings/:id/reschedule', student, rescheduleAppointment);
router.post('/meetings/:id/cancel', requireRole(Role.ADVISOR, Role.ADVISING_STUDENT), cancelAppointment);

router.get('/students/:studentId/history', requireRole(Role.ADVISOR, Role.COORDINATOR), getStudentHistory);
router.get('/meetings', requireRole(Role.COORDINATOR), listAllMeetings);

export default router;
