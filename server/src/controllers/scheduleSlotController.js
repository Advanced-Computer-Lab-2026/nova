import mongoose from 'mongoose';
import Role from '../data/enums/role.enum.js';
import CourseOffering from '../models/CourseOffering.js';
import StudentSchedule from '../models/StudentSchedule.js';
import User from '../models/User.js';
import { buildScheduleView } from '../services/scheduleViewService.js';
import { releaseReservedSlots } from '../services/scheduleCapacityService.js';

const editableStatuses = ['draft', 'ready_for_student_review'];

// Req 78: remove exactly one slot from an editable advising schedule.
export async function removeStudentScheduleSlot(req, res, next) {
  const session = await mongoose.startSession();
  let refreshedSchedule;
  try {
    const { studentId, scheduleId, courseId, slotId } = req.params;
    if (![scheduleId, courseId, slotId].every(mongoose.isValidObjectId)) {
      return res.status(400).json({ message: 'Invalid schedule, course or slot ID.' });
    }

    const student = await User.findOne({
      'student.studentId': String(studentId).trim(),
      role: Role.ADVISING_STUDENT
    }).select('fullName email role student');
    if (!student) return res.status(404).json({ message: 'Advising student not found.' });

    await session.withTransaction(async () => {
      const schedule = await StudentSchedule.findOne({ _id: scheduleId, student: student._id }).session(session);
      if (!schedule) {
        const error = new Error('Student schedule not found.');
        error.status = 404;
        throw error;
      }
      if (!editableStatuses.includes(schedule.status)) {
        const error = new Error('Slots can only be removed from a draft or review-ready schedule.');
        error.status = 409;
        throw error;
      }

      const scheduledCourse = schedule.courses.find((entry) =>
        String(entry.course) === courseId && entry.slots.some((id) => String(id) === slotId)
      );
      if (!scheduledCourse) {
        const error = new Error('This slot is no longer assigned to the selected course.');
        error.status = 409;
        throw error;
      }
      if (scheduledCourse.slots.filter((id) => String(id) === slotId).length !== 1) {
        const error = new Error('This schedule contains a duplicate slot assignment. No changes were saved.');
        error.status = 409;
        throw error;
      }
      const reservedMatches = (scheduledCourse.reservedSlots ?? []).filter((id) => String(id) === slotId).length;
      if (reservedMatches !== 1) {
        const error = new Error('This slot capacity record needs reconciliation before it can be removed.');
        error.status = 409;
        throw error;
      }

      const offering = await CourseOffering.findById(scheduledCourse.offering).session(session);
      const slot = offering?.slots.id(slotId);
      if (!offering || !slot) {
        const error = new Error('The assigned slot or its course offering could not be found.');
        error.status = 404;
        throw error;
      }

      // Claim the removal first so retries and concurrent requests cannot remove it twice.
      const removed = await StudentSchedule.updateOne(
        {
          _id: scheduleId,
          student: student._id,
          status: { $in: editableStatuses },
          courses: { $elemMatch: { course: courseId, offering: scheduledCourse.offering, slots: slotId } }
        },
        { $pull: {
          'courses.$[course].slots': new mongoose.Types.ObjectId(slotId),
          'courses.$[course].reservedSlots': new mongoose.Types.ObjectId(slotId)
        } },
        {
          arrayFilters: [{ 'course.course': courseId, 'course.offering': scheduledCourse.offering }],
          session
        }
      );
      if (removed.modifiedCount !== 1) {
        const error = new Error('This slot is no longer assigned to the selected course. Refresh the schedule and try again.');
        error.status = 409;
        throw error;
      }
      await releaseReservedSlots({ offeringId: scheduledCourse.offering, slotIds: [slotId], session });

      const updatedSchedule = await StudentSchedule.findById(scheduleId).session(session).populate([
        { path: 'term', select: 'academicYear season' },
        { path: 'courses.course', select: 'code name creditHours courseType' },
        { path: 'courses.offering', select: 'instructors slots' }
      ]);
      const { view, issues } = buildScheduleView(updatedSchedule, student);
      refreshedSchedule = { ...view, isComplete: issues.length === 0, issues };
    });

    return res.status(200).json({
      message: 'Assigned slot removed from the schedule.',
      schedule: refreshedSchedule
    });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ message: error.message });
    return next(error);
  } finally {
    await session.endSession();
  }
}
