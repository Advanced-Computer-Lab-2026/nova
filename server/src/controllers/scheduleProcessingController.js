import mongoose from 'mongoose';
import Role from '../data/enums/role.enum.js';
import ScheduleActivity from '../models/ScheduleActivity.js';
import StudentSchedule from '../models/StudentSchedule.js';
import User from '../models/User.js';
import { buildScheduleView, ScheduleStatus } from '../services/scheduleViewService.js';
import { handleError, httpError } from '../services/scheduleTemplateService.js';
import { populateScheduleForValidation, validateAdvisingSchedule } from '../services/scheduleValidationService.js';
import { adjustSeats } from './studentScheduleController.js';

// Requests that must be resolved before a schedule can be processed (req 81).
// The models are added by other requirements (slot changes: req 40-48, extra hours: req 83-92);
// until a model exists, nothing of that kind can be pending.
const UNRESOLVED_REQUESTS = [
  {
    model: 'SlotChangeRequest',
    filter: (schedule) => ({ schedule: schedule._id, status: 'Pending' }),
    message: (count) => `${count} slot-change request(s) are still pending.`
  },
  {
    model: 'ExtraHoursRequest',
    filter: (schedule) => ({
      student: schedule.student,
      term: schedule.term?._id ?? schedule.term,
      status: { $in: ['Pending Approval', 'Awaiting Payment Choice', 'Failed'] }
    }),
    message: (count) => `${count} extra-hours request(s) still need a Coordinator decision or a payment choice.`
  }
];

async function findUnresolvedRequests(schedule) {
  const blockers = [];
  for (const { model, filter, message } of UNRESOLVED_REQUESTS) {
    const Model = mongoose.models[model];
    if (!Model) continue;
    const count = await Model.countDocuments(filter(schedule));
    if (count > 0) blockers.push(message(count));
  }
  return blockers;
}

function loadSchedule(scheduleId, studentUserId, session) {
  return populateScheduleForValidation(
    StudentSchedule.findOne({ _id: scheduleId, student: studentUserId }).session(session ?? null)
  );
}

// Req 81: an Advisor or Coordinator finalizes a valid advising schedule.
// Only a schedule that is Ready for Student Review (req 80) can be processed. Processing is
// blocked by validation issues (req 79), a pending slot-change request, or an extra-hours
// request that still needs a decision or payment choice. It reserves a seat in every assigned
// slot and records the action in the schedule activity history (req 123).
export async function processStudentSchedule(req, res, next) {
  const session = await mongoose.startSession();
  try {
    const { studentId, scheduleId } = req.params;
    if (!mongoose.isValidObjectId(scheduleId)) throw httpError(400, 'Invalid schedule ID.');

    const student = await User.findOne({
      'student.studentId': String(studentId).trim(),
      role: Role.ADVISING_STUDENT
    }).select('fullName email role student');
    if (!student) throw httpError(404, 'Advising student not found.');

    const schedule = await loadSchedule(scheduleId, student._id);
    if (!schedule) throw httpError(404, 'Student schedule not found.');
    if (schedule.status === ScheduleStatus.PROCESSED) {
      throw httpError(409, 'This schedule is already processed.');
    }
    if (schedule.status !== ScheduleStatus.READY_FOR_STUDENT_REVIEW) {
      throw httpError(409, 'Only a schedule marked Ready for Student Review can be processed.');
    }

    const issues = [
      ...(await validateAdvisingSchedule(schedule, student)),
      ...(await findUnresolvedRequests(schedule))
    ];
    if (issues.length > 0) {
      return res.status(409).json({ message: 'The schedule cannot be processed yet.', issues });
    }

    let processed;
    await session.withTransaction(async () => {
      // Claim the schedule first, so two people pressing Process at once cannot both succeed.
      const claimed = await StudentSchedule.updateOne(
        { _id: schedule._id, status: ScheduleStatus.READY_FOR_STUDENT_REVIEW, updatedAt: schedule.updatedAt },
        { $set: { status: ScheduleStatus.PROCESSED, processedAt: new Date() } },
        { session }
      );
      if (claimed.modifiedCount !== 1) {
        throw httpError(409, 'The schedule changed while it was being processed. Refresh it and try again.');
      }

      // Throws, and rolls everything back, if any slot is full or no longer published.
      await adjustSeats(
        schedule.courses.map((entry) => ({ offering: entry.offering._id, slots: entry.slots })),
        1,
        session
      );

      await ScheduleActivity.create([{
        action: 'processed',
        student: student._id,
        studentId: student.student.studentId,
        schedule: schedule._id,
        term: schedule.term._id,
        scheduleVersion: schedule.version ?? 1,
        staff: {
          user: req.user._id,
          fullName: req.user.fullName,
          email: req.user.email,
          role: req.user.role
        }
      }], { session });

      processed = await loadSchedule(schedule._id, student._id, session);
    });

    const { view, issues: remainingIssues } = buildScheduleView(processed, student);
    return res.status(200).json({
      message: `${student.fullName}'s schedule is processed. The student can now view and download it.`,
      schedule: { ...view, version: processed.version ?? 1, isComplete: remainingIssues.length === 0, issues: remainingIssues }
    });
  } catch (error) {
    return handleError(error, res, next);
  } finally {
    await session.endSession();
  }
}
