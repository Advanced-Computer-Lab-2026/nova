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
import { changeStudentScheduleSlotController } from '../controllers/scheduleSlotChangeController.js';
import { addEligibleStudentScheduleCourse, removeStudentScheduleCourse } from '../controllers/scheduleCourseController.js';
import {
  assignDraftCourseSlotsController,
  getDraftCourseSlotOptionsController
} from '../controllers/scheduleSlotAssignmentController.js';
import { createAdvisingDraft } from '../controllers/advisingDraftController.js';

const router = express.Router();

const requireStudent = requireRole(Role.NORMAL_STUDENT, Role.ADVISING_STUDENT);
const requireStaff = requireRole(Role.ADVISOR, Role.COORDINATOR, Role.ADMINISTRATOR);

router.use(requireAuthenticated);

router.get('/me', requireStudent, getMySchedule); // req 31
router.get('/me/courses', requireStudent, getMyRegisteredCourses); // req 32
router.get('/me/courses/:courseId', requireStudent, getMyRegisteredCourse); // req 33
router.get('/me/download', requireStudent, downloadMySchedule); // req 49
router.get('/students/:studentId', requireStaff, getStudentSchedule); // req 31
router.post('/students/:studentId/draft', requireAdvisorOrCoordinator, createAdvisingDraft); // req 62
router.post('/students/:studentId/:scheduleId/courses', requireAdvisorOrCoordinator, addEligibleStudentScheduleCourse); // req 71
router.get(
  '/students/:studentId/:scheduleId/courses/:courseId/slot-options',
  requireAdvisorOrCoordinator,
  getDraftCourseSlotOptionsController
); // req 76
router.post(
  '/students/:studentId/:scheduleId/courses/:courseId/slots',
  requireAdvisorOrCoordinator,
  assignDraftCourseSlotsController
); // req 76
router.put(
  '/students/:studentId/:scheduleId/courses/:courseId/slots/:slotId',
  requireAdvisorOrCoordinator,
  changeStudentScheduleSlotController
); // req 77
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

export default router;
