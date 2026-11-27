import mongoose from 'mongoose';
import Role from '../data/enums/role.enum.js';
import CourseOffering from '../models/CourseOffering.js';
import StudentSchedule from '../models/StudentSchedule.js';
import User from '../models/User.js';
import MandatoryCourseRemoval from '../models/MandatoryCourseRemoval.js';
import { buildAcademicHistory, findAcademicRecords } from '../services/academicHistoryService.js';
import { buildScheduleView } from '../services/scheduleViewService.js';
import { releaseReservedSlots } from '../services/scheduleCapacityService.js';
import { findEligibleCourses } from '../services/eligibleCourseService.js';

// Req 71: add one Req 70 eligible non-mandatory course without reserving any slots.
export async function addEligibleStudentScheduleCourse(req, res, next) {
  const { studentId, scheduleId } = req.params;
  const courseId = String(req.body?.courseId ?? '');
  if (!mongoose.isValidObjectId(scheduleId) || !mongoose.isValidObjectId(courseId)) {
    return res.status(400).json({ message: 'Valid schedule and course IDs are required.' });
  }
  try {
    const student = await User.findOne({ 'student.studentId': String(studentId).trim(), role: Role.ADVISING_STUDENT })
      .select('_id fullName email role student').lean();
    if (!student) throw notFound('Advising student not found.');
    if (req.user.role === Role.ADVISOR && String(student.student?.assignedAdvisor ?? '') !== String(req.user._id)) {
      return res.status(403).json({ message: 'Advisors may work only on schedules for their assigned students.' });
    }
    const schedule = await StudentSchedule.findOne({ _id: scheduleId, student: student._id });
    if (!schedule) throw notFound('Student schedule not found.');
    if (schedule.status !== 'draft') throw conflict('A course can only be added to a draft schedule.');
    const eligibility = await findEligibleCourses({ studentIdentifier: student.student.studentId, termId: String(schedule.term), draftId: scheduleId });
    const eligible = eligibility.courses.find((course) => course.courseId === courseId);
    if (!eligible) throw conflict('This course is not eligible for the selected student and term, or is mandatory.');

    if (eligible.blockedReason) throw conflict(eligible.blockedReason);

    // MongoDB applies this conditional push atomically on the schedule document. Concurrent
    // requests for the same course cannot both append an entry.
    const updated = await StudentSchedule.findOneAndUpdate(
      { _id: schedule._id, student: student._id, status: 'draft', updatedAt: schedule.updatedAt, 'courses.course': { $ne: courseId } },
      { $push: { courses: { course: courseId, offering: eligible.offeringId, slots: [], reservedSlots: [] } } },
      { returnDocument: 'after', runValidators: true }
    );
    if (!updated) throw conflict('The draft changed. Refresh and try again.');
    await updated.populate([
      { path: 'term', select: 'academicYear season' },
      { path: 'courses.course', select: 'code name creditHours courseType' },
      { path: 'courses.offering', select: 'instructors slots' }
    ]);
    const { view, issues } = buildScheduleView(updated, student);
    return res.status(200).json({ message: 'Course added to the draft schedule.', schedule: { ...view, isComplete: issues.length === 0, issues } });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ message: error.message });
    return next(error);
  }
}

function conflict(message) {
  const error = new Error(message);
  error.status = 409;
  return error;
}

function notFound(message) {
  const error = new Error(message);
  error.status = 404;
  return error;
}

// Req 72: remove one non-mandatory course and release its recorded slot capacity.
export async function removeStudentScheduleCourse(req, res, next) {
  const { studentId, scheduleId, courseId } = req.params;
  if (![scheduleId, courseId].every(mongoose.isValidObjectId)) {
    return res.status(400).json({ message: 'Invalid schedule or course ID.' });
  }

  const session = await mongoose.startSession();
  let refreshedSchedule;

  try {
    await session.withTransaction(async () => {
      const student = await User.findOne({
        'student.studentId': String(studentId).trim(),
        role: Role.ADVISING_STUDENT
      }).select('fullName email role student').session(session);
      if (!student) throw notFound('Advising student not found.');

      const schedule = await StudentSchedule.findOne({ _id: scheduleId, student: student._id }).session(session);
      if (!schedule) throw notFound('Student schedule not found.');
      if (schedule.status !== 'draft') {
        throw conflict('A course can only be removed from a draft schedule.');
      }

      const matchingCourses = schedule.courses.filter((entry) => String(entry.course) === courseId);
      if (!matchingCourses.length) {
        throw conflict('This course is no longer assigned to the selected schedule. Refresh and try again.');
      }
      if (matchingCourses.length !== 1) {
        throw conflict('This schedule contains duplicate assignments for the course. No changes were saved.');
      }

      const academicRecords = await findAcademicRecords(student._id).session(session);
      const history = buildAcademicHistory(student, academicRecords);
      const mandatory = history.remaining.some((course) =>
        String(course.courseId) === courseId && ['failed', 'unattended'].includes(course.status)
      );
      const approvedRemoval = mandatory && await MandatoryCourseRemoval.exists({ student: student._id, course: courseId, status: 'approved' }).session(session);
      if (mandatory && !approvedRemoval) {
        throw conflict('This course is mandatory because it was failed or unattended and cannot be removed.');
      }

      const scheduledCourse = matchingCourses[0];
      const slotIds = scheduledCourse.slots.map(String);
      if (new Set(slotIds).size !== slotIds.length) {
        throw conflict('This course contains duplicate slot assignments. No changes were saved.');
      }
      const reservedSlotIds = (scheduledCourse.reservedSlots ?? []).map(String);
      if (new Set(reservedSlotIds).size !== reservedSlotIds.length
        || reservedSlotIds.length !== slotIds.length
        || reservedSlotIds.some((id) => !slotIds.includes(id))) {
        throw conflict('This course capacity record needs reconciliation before it can be removed.');
      }

      let offering = null;
      if (slotIds.length) {
        offering = await CourseOffering.findOne({ _id: scheduledCourse.offering, course: courseId }).session(session);
        if (!offering) throw notFound('The course offering for this schedule entry could not be found.');
        if (slotIds.some((slotId) => !offering.slots.id(slotId))) {
          throw conflict('An assigned slot no longer exists in the course offering. No changes were saved.');
        }
      }

      // Pulling the course is conditional, so retries or concurrent removals cannot
      // remove it twice. The transaction releases only its recorded reservations below.
      const removed = await StudentSchedule.updateOne(
        {
          _id: scheduleId,
          student: student._id,
          status: 'draft',
          courses: { $elemMatch: { course: courseId, offering: scheduledCourse.offering } }
        },
        { $pull: { courses: { course: courseId, offering: scheduledCourse.offering } } },
        { session }
      );
      if (removed.modifiedCount !== 1) {
        throw conflict('This course is no longer assigned to the selected schedule. Refresh and try again.');
      }
      await releaseReservedSlots({ offeringId: scheduledCourse.offering, slotIds: reservedSlotIds, session });

      const updatedSchedule = await StudentSchedule.findById(scheduleId).session(session).populate([
        { path: 'term', select: 'academicYear season' },
        { path: 'courses.course', select: 'code name creditHours courseType' },
        { path: 'courses.offering', select: 'instructors slots' }
      ]);
      const { view, issues } = buildScheduleView(updatedSchedule, student);
      refreshedSchedule = { ...view, isComplete: issues.length === 0, issues };
    });

    return res.status(200).json({
      message: 'Course removed from the draft schedule.',
      schedule: refreshedSchedule
    });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ message: error.message });
    return next(error);
  } finally {
    await session.endSession();
  }
}
