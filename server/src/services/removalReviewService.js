import mongoose from 'mongoose';
import MandatoryCourseRemoval from '../models/MandatoryCourseRemoval.js';
import StudentSchedule from '../models/StudentSchedule.js';
import { releaseReservedSlots } from './scheduleCapacityService.js';

export const reviewError = (status, message) => Object.assign(new Error(message), { status });
export function parseDecision(body) {
  if (!['approved', 'rejected'].includes(body?.status)) throw reviewError(400, 'Choose approve or reject.');
  if (typeof body.responseNote !== 'string' || !body.responseNote.trim() || body.responseNote.trim().length > 1000) throw reviewError(400, 'Provide a response note between 1 and 1000 characters.');
  return { status: body.status, responseNote: body.responseNote.trim() };
}

// Dependency injection keeps transaction behaviour testable without touching student records.
export async function decideRemoval({ id, actorId, body }, dependencies = {}) {
  const Request = dependencies.Request || MandatoryCourseRemoval;
  const Schedule = dependencies.Schedule || StudentSchedule;
  const release = dependencies.release || releaseReservedSlots;
  const startSession = dependencies.startSession || (() => mongoose.startSession());
  if (!mongoose.isValidObjectId(id)) throw reviewError(400, 'Invalid removal request ID.');
  const decision = parseDecision(body);
  const session = await startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      // Only one coordinator can claim a pending request. A retry cannot release seats twice.
      const request = await Request.findOneAndUpdate({ _id: id, status: 'pending' }, { $set: { ...decision, reviewedBy: actorId, reviewedAt: new Date() } }, { session, returnDocument: 'after', runValidators: true });
      if (!request) throw reviewError(409, 'This request was already decided or no longer exists. Refresh the list.');
      let affectedSchedules = 0;
      if (decision.status === 'approved') {
        const schedules = await Schedule.find({ student: request.student, status: { $in: ['draft', 'ready_for_student_review'] }, 'courses.course': request.course }).session(session);
        for (const schedule of schedules) {
          const entries = schedule.courses.filter(c => String(c.course) === String(request.course));
          if (entries.length !== 1) throw reviewError(409, 'Duplicate course assignments need correction before approval.');
          const entry = entries[0];
          const slots = (entry.slots || []).map(String), reserved = (entry.reservedSlots || []).map(String);
          if (slots.length !== new Set(slots).size || reserved.length !== slots.length || reserved.some(id => !slots.includes(id))) throw reviewError(409, 'Slot reservations need reconciliation before approval. No changes were saved.');
          const changed = await Schedule.updateOne({ _id: schedule._id, status: schedule.status, updatedAt: schedule.updatedAt }, { $pull: { courses: { course: request.course } }, $set: { status: 'draft' } }, { session });
          if (changed.modifiedCount !== 1) throw reviewError(409, 'A schedule changed during review. Refresh and try again.');
          await release({ offeringId: entry.offering, slotIds: reserved, session });
          affectedSchedules++;
        }
      }
      result = { requestId: String(request._id), status: decision.status, affectedSchedules, message: decision.status === 'approved' ? `Removal approved. Updated ${affectedSchedules} unprocessed schedule(s). Processed schedules were not changed.` : 'Removal rejected. The course remains mandatory.' };
    });
    return result;
  } finally { await session.endSession(); }
}

export function parseReviewFilters(query) {
  const result = {};
  if (query.search !== undefined) {
    if (typeof query.search !== 'string' || query.search.length > 100) throw reviewError(400, 'Search must be at most 100 characters.');
    result.search = query.search.trim();
  }
  if (query.status) {
    if (!['pending', 'approved', 'rejected'].includes(query.status)) throw reviewError(400, 'Invalid request status.');
    result.status = query.status;
  }
  if (query.advisor) {
    if (typeof query.advisor !== 'string' || !mongoose.isValidObjectId(query.advisor)) throw reviewError(400, 'Invalid advisor.');
    result.advisor = query.advisor;
  }
  for (const field of ['from', 'to']) if (query[field]) {
    const value = query[field];
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(value)) || new Date(value).toISOString().slice(0, 10) !== value) throw reviewError(400, 'Use a valid submission date.');
    result[field] = value;
  }
  if (result.from && result.to && result.from > result.to) throw reviewError(400, 'The end date must not precede the start date.');
  const page = query.page === undefined ? 1 : Number(query.page);
  if (!Number.isInteger(page) || page < 1 || page > 100000) throw reviewError(400, 'Invalid page.');
  result.page = page;
  return result;
}
