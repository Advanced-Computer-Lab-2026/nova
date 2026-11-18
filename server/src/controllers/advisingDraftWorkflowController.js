import mongoose from 'mongoose';
import Role from '../data/enums/role.enum.js';
import AcademicRecord from '../models/AcademicRecord.js';
import MandatoryCourseRemoval from '../models/MandatoryCourseRemoval.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import ScheduleActivity from '../models/ScheduleActivity.js';
import SlotChangeRequest, { SlotChangeStatus } from '../models/SlotChangeRequest.js';
import StudentSchedule from '../models/StudentSchedule.js';
import User from '../models/User.js';
import { buildAcademicHistory } from '../services/academicHistoryService.js';
import { calculateAllowance } from '../services/advisingOverviewService.js';
import { advisingStudentQuery } from '../services/advisingStudentLookup.js';
import { buildMandatoryCourseCandidates } from '../services/mandatoryCourseCandidates.js';
import { findDraftValidationIssues, summarizeIssues } from '../services/scheduleValidationService.js';
import { buildScheduleView, ScheduleStatus } from '../services/scheduleViewService.js';
import { getActivatedExtraHours } from '../services/scheduleCreditHoursService.js';

const fail = (status, message) => Object.assign(new Error(message), { status });

// Req 82: for schedules that were reopened and not processed again since, the reason plus when and
// by whom (from the req 123 history). Returns a Map of schedule ID -> { reason, at, by }.
async function findReopenings(schedules) {
  const reopened = schedules.filter((schedule) => schedule.reopeningReason);
  if (!reopened.length) return new Map();
  const latest = await ScheduleActivity.aggregate([
    { $match: { schedule: { $in: reopened.map((schedule) => schedule._id) }, action: 'reopened' } },
    { $sort: { occurredAt: -1 } },
    { $group: { _id: '$schedule', at: { $first: '$occurredAt' }, by: { $first: '$staffFullName' } } }
  ]);
  const byId = new Map(latest.map((entry) => [String(entry._id), entry]));
  return new Map(reopened.map((schedule) => {
    const entry = byId.get(String(schedule._id));
    return [String(schedule._id), { reason: schedule.reopeningReason, at: entry?.at ?? null, by: entry?.by ?? null }];
  }));
}
const editable = [ScheduleStatus.DRAFT, ScheduleStatus.READY_FOR_STUDENT_REVIEW];

function sendError(error, res, next) {
  if (error.status) return res.status(error.status).json({ message: error.message, ...(error.details ?? {}) });
  return next(error);
}

// The schedule of an advising student the signed-in Advisor or Coordinator may work on.
// Advisors are limited to their assigned students, as when processing a schedule.
async function loadStaffSchedule(req) {
  const { studentId, scheduleId } = req.params;
  if (!mongoose.isValidObjectId(scheduleId)) throw fail(400, 'A valid schedule ID is required.');
  const query = advisingStudentQuery(String(studentId ?? '').trim());
  if (!query) throw fail(400, 'Use the advising student account ID or student ID (for example 61-1001).');
  const student = await User.findOne(query).select('fullName email role student').lean();
  if (!student) throw fail(404, 'Advising student not found.');
  if (req.user.role === Role.ADVISOR && String(student.student?.assignedAdvisor ?? '') !== String(req.user._id)) {
    throw fail(403, 'Advisors may work only on schedules for their assigned students.');
  }
  const schedule = await StudentSchedule.findOne({ _id: scheduleId, student: student._id });
  if (!schedule) throw fail(404, 'Student schedule not found.');
  return { student, schedule };
}

// Runs every Req 79 check against the schedule as it is now. Also used when processing (req 81).
export async function validateSchedule(schedule, student) {
  await schedule.populate([
    { path: 'courses.course', select: 'code name creditHours prerequisites', populate: { path: 'prerequisites', select: 'code' } },
    { path: 'courses.offering', select: 'isPublished term slots' }
  ]);
  const [records, approvedRemovals] = await Promise.all([
    AcademicRecord.find({ student: student._id })
      .populate({ path: 'courses.course', select: 'code name creditHours offeringSeasons prerequisites recommendedSemester', populate: { path: 'prerequisites', select: 'code name' } })
      .lean(),
    MandatoryCourseRemoval.find({ student: student._id, status: 'approved' }).distinct('course')
  ]);
  const history = buildAcademicHistory(student, records);
  const mandatory = buildMandatoryCourseCandidates(records, new Set(approvedRemovals.map(String)))
    .map((candidate) => ({ courseId: String(candidate.course._id), code: candidate.course.code }));

  const courses = schedule.courses.map((entry) => ({
    courseId: String(entry.course?._id ?? entry.course),
    code: entry.course?.code ?? 'Unknown course',
    creditHours: entry.course?.creditHours ?? 0,
    prerequisites: (entry.course?.prerequisites ?? []).map((prerequisite) => ({ id: String(prerequisite._id), code: prerequisite.code })),
    slotIds: entry.slots.map(String),
    reservedSlotIds: (entry.reservedSlots ?? []).map(String),
    offering: entry.offering
      ? {
        isPublished: entry.offering.isPublished,
        termId: String(entry.offering.term),
        slots: entry.offering.slots.map((slot) => ({
          id: String(slot._id), type: slot.type, groupNumber: slot.groupNumber, day: slot.day, startTime: slot.startTime,
          endTime: slot.endTime, maximumCapacity: slot.maximumCapacity, assignedStudentCount: slot.assignedStudentCount
        }))
      }
      : null
  }));

  const allowance = calculateAllowance(student);
  const activatedExtra = allowance.canReceiveIncrease
    ? await getActivatedExtraHours(student._id, schedule.term)
    : 0;
  const { issues, creditHours } = findDraftValidationIssues({
    courses,
    mandatoryCourses: mandatory,
    completedCourseIds: new Set(history.completed.map((course) => String(course.courseId))),
    allowance,
    approvedExtraHours: activatedExtra,
    termId: String(schedule.term)
  });
  return { issues, creditHours };
}

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

// Req 81: everything that stops a schedule from being processed; an empty list means it can be processed.
// Pass the issues from validateSchedule so the schedule is not checked twice.
export async function findProcessingBlockers(schedule, student, issues) {
  const blockers = [];
  if (schedule.status === ScheduleStatus.DRAFT) {
    blockers.push({ code: 'not_ready_for_review', message: 'Mark the schedule Ready for Student Review first, so the student can review it before it is final.' });
  }
  if (issues.length > 0) {
    blockers.push({ code: 'validation_issues', message: `The schedule has ${plural(issues.length, 'validation issue')}. Resolve ${issues.length === 1 ? 'it' : 'them'} first.` });
  }
  // Extra-hours requests of this student for this schedule's term (reqs 83-92). Only active requests
  // count: withdrawn, rejected, refunded or cancelled ones no longer hold anything up.
  const extraHours = { student: student._id, term: schedule.term, active: true };
  const [pendingSlotChanges, pendingRemovals, pendingExtraHours, awaitingPayment] = await Promise.all([
    SlotChangeRequest.countDocuments({ schedule: schedule._id, status: SlotChangeStatus.PENDING }),
    MandatoryCourseRemoval.countDocuments({ student: student._id, status: 'pending' }),
    ExtraHoursRequest.countDocuments({ ...extraHours, decision: 'pending' }),
    // Approved, but the student has not paid or chosen the installment yet (a failed or cancelled
    // card payment also still waits for the student's choice).
    ExtraHoursRequest.countDocuments({ ...extraHours, decision: 'approved', settlementStatus: { $in: ['awaiting_payment_choice', 'failed', 'cancelled'] } })
  ]);
  if (pendingSlotChanges > 0) {
    blockers.push({ code: 'pending_slot_change', message: `${plural(pendingSlotChanges, 'slot-change request')} ${pendingSlotChanges === 1 ? 'is' : 'are'} still Pending. Approve or reject ${pendingSlotChanges === 1 ? 'it' : 'them'} first.` });
  }
  if (pendingRemovals > 0) {
    blockers.push({ code: 'pending_approval', message: `${plural(pendingRemovals, 'mandatory-course removal request')} ${pendingRemovals === 1 ? 'is' : 'are'} still waiting for Coordinator approval.` });
  }
  if (pendingExtraHours > 0) {
    blockers.push({ code: 'pending_extra_hours_approval', message: 'An extra-hours request for this term is still waiting for Coordinator approval. Approve or reject it first.' });
  }
  if (awaitingPayment > 0) {
    blockers.push({ code: 'awaiting_payment_choice', message: 'An approved extra-hours request is still waiting for the student to pay or add it to the next installment.' });
  }
  return blockers;
}

// Req 79: all validation issues of a draft, before it is marked ready or processed.
export async function getScheduleValidation(req, res, next) {
  try {
    const { student, schedule } = await loadStaffSchedule(req);
    if (!editable.includes(schedule.status)) throw fail(409, 'Only a draft or review-ready schedule can be validated.');
    const { issues, creditHours } = await validateSchedule(schedule, student);
    // Req 81: what still stops a review-ready schedule from being processed.
    const blockers = schedule.status === ScheduleStatus.READY_FOR_STUDENT_REVIEW ? await findProcessingBlockers(schedule, student, issues) : null;
    const reopenings = await findReopenings([schedule]);
    return res.status(200).json({
      reopened: reopenings.get(String(schedule._id)) ?? null,
      processing: blockers ? { canProcess: blockers.length === 0, blockers } : null,
      scheduleId: String(schedule._id),
      status: schedule.status,
      isValid: issues.length === 0,
      issueCount: issues.length,
      summary: summarizeIssues(issues),
      issues,
      creditHours
    });
  } catch (error) {
    return sendError(error, res, next);
  }
}

// Req 80: mark a complete, valid schedule Ready for Student Review. The advising student can then
// see it (read-only) and send slot-change requests; the status change itself notifies the student.
export async function markScheduleReady(req, res, next) {
  try {
    const { student, schedule } = await loadStaffSchedule(req);
    if (schedule.status === ScheduleStatus.READY_FOR_STUDENT_REVIEW) throw fail(409, 'This schedule is already marked Ready for Student Review.');
    if (schedule.status !== ScheduleStatus.DRAFT) throw fail(409, 'Only a draft schedule can be marked Ready for Student Review.');

    const { issues } = await validateSchedule(schedule, student);
    if (issues.length > 0) {
      throw Object.assign(
        fail(409, `The schedule still has ${issues.length} validation issue${issues.length === 1 ? '' : 's'} and cannot be marked Ready for Student Review.`),
        { details: { issues, summary: summarizeIssues(issues) } }
      );
    }

    // One conditional write: if anyone edited the schedule or changed its status since it was
    // checked above, nothing changes and the staff member is asked to check again.
    const updated = await StudentSchedule.findOneAndUpdate(
      { _id: schedule._id, status: ScheduleStatus.DRAFT, updatedAt: schedule.updatedAt },
      { $set: { status: ScheduleStatus.READY_FOR_STUDENT_REVIEW } }
    );
    if (!updated) throw fail(409, 'The schedule changed while it was being checked. Check it again before marking it ready.');

    return res.status(200).json({
      message: `The schedule is now Ready for Student Review. ${student.fullName} can view it.`,
      scheduleId: String(updated._id),
      status: updated.status
    });
  } catch (error) {
    return sendError(error, res, next);
  }
}

// Req 74: save an incomplete schedule as a draft. Everything entered so far is already stored, so
// this records who saved it and when, accepts any number of validation issues, and tells the
// staff member what is left to do. The draft stays hidden from the student until Req 80.
export async function saveDraft(req, res, next) {
  try {
    const { student, schedule } = await loadStaffSchedule(req);
    if (schedule.status !== ScheduleStatus.DRAFT) throw fail(409, 'Only a draft schedule can be saved as a draft.');

    const savedAt = new Date();
    const saved = await StudentSchedule.findOneAndUpdate(
      { _id: schedule._id, status: ScheduleStatus.DRAFT },
      { $set: { draftSavedAt: savedAt, draftSavedBy: req.user._id } },
      { returnDocument: 'after' }
    );
    if (!saved) throw fail(409, 'The schedule is no longer a draft.');

    const { issues } = await validateSchedule(saved, student);
    return res.status(200).json({
      message: issues.length === 0
        ? 'Draft saved. It has no validation issues and can be marked Ready for Student Review.'
        : `Draft saved with ${issues.length} open validation issue${issues.length === 1 ? '' : 's'}. You can continue editing it later.`,
      scheduleId: String(saved._id),
      savedAt,
      issueCount: issues.length,
      isComplete: issues.length === 0
    });
  } catch (error) {
    return sendError(error, res, next);
  }
}

// Req 74: the drafts a staff member can continue editing. Advisors see their assigned students'
// drafts, Coordinators see every advising student's.
export async function listDrafts(req, res, next) {
  try {
    const studentFilter = { role: Role.ADVISING_STUDENT };
    if (req.user.role === Role.ADVISOR) studentFilter['student.assignedAdvisor'] = req.user._id;
    const students = await User.find(studentFilter).select('fullName student.studentId student.major student.currentSemester').lean();
    const byId = new Map(students.map((student) => [String(student._id), student]));

    const schedules = await StudentSchedule.find({ student: { $in: [...byId.keys()] }, status: ScheduleStatus.DRAFT })
      .sort({ updatedAt: -1 })
      .limit(200)
      .populate('term', 'academicYear season')
      .populate('courses.course', 'creditHours')
      .populate('courses.offering', 'slots')
      .exec();

    const reopenings = await findReopenings(schedules);
    return res.status(200).json({
      drafts: schedules.map((schedule) => {
        const student = byId.get(String(schedule.student));
        return {
          reopened: reopenings.get(String(schedule._id)) ?? null,
          scheduleId: String(schedule._id),
          student: { studentId: student.student?.studentId ?? null, fullName: student.fullName, major: student.student?.major ?? null, semester: student.student?.currentSemester ?? null },
          term: schedule.term ? { academicYear: schedule.term.academicYear, season: schedule.term.season } : null,
          courseCount: schedule.courses.length,
          assignedSlotCount: schedule.courses.reduce((total, entry) => total + entry.slots.length, 0),
          creditHours: schedule.courses.reduce((total, entry) => total + (entry.course?.creditHours ?? 0), 0),
          lastSavedAt: schedule.draftSavedAt ?? null,
          updatedAt: schedule.updatedAt
        };
      })
    });
  } catch (error) {
    return next(error);
  }
}
