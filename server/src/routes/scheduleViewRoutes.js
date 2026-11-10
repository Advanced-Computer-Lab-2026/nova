import express from 'express';
import {
  downloadMySchedule,
  getMyRegisteredCourse,
  getMyRegisteredCourses,
  getMySchedule,
  getStudentSchedule
} from '../controllers/scheduleViewController.js';
import Role from '../data/enums/role.enum.js';
import requireAuthenticated from '../middleware/requireAuthenticated.js';
import requireAdvisorOrCoordinator from '../middleware/requireAdvisorOrCoordinator.js';
import requireRole from '../middleware/requireRole.js';
import { removeStudentScheduleSlot } from '../controllers/scheduleSlotController.js';
import { removeStudentScheduleCourse } from '../controllers/scheduleCourseController.js';
import { processStudentSchedule } from '../controllers/scheduleProcessingController.js';

const router = express.Router();

const requireStudent = requireRole(Role.NORMAL_STUDENT, Role.ADVISING_STUDENT);
const requireStaff = requireRole(Role.ADVISOR, Role.COORDINATOR, Role.ADMINISTRATOR);

router.use(requireAuthenticated);

router.get('/me', requireStudent, getMySchedule); // req 31
router.get('/me/courses', requireStudent, getMyRegisteredCourses); // req 32
router.get('/me/courses/:courseId', requireStudent, getMyRegisteredCourse); // req 33
router.get('/me/download', requireStudent, downloadMySchedule); // req 49
router.get('/students/:studentId', requireStaff, getStudentSchedule); // req 31
router.delete(
  '/students/:studentId/:scheduleId/courses/:courseId',
  requireAdvisorOrCoordinator,
  removeStudentScheduleCourse
); // req 72
router.delete(
  '/students/:studentId/:scheduleId/courses/:courseId/slots/:slotId',
  requireAdvisorOrCoordinator,
  removeStudentScheduleSlot
); // req 78
router.post(
  '/students/:studentId/:scheduleId/process',
  requireAdvisorOrCoordinator,
  processStudentSchedule
); // req 81

export default router;
