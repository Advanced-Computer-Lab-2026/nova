import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { afterEach, describe, it, mock } from 'node:test';
import AcademicRecord from '../../src/models/AcademicRecord.js';
import ExtraHoursRequest from '../../src/models/ExtraHoursRequest.js';
import MandatoryCourseRemoval from '../../src/models/MandatoryCourseRemoval.js';
import SlotChangeRequest from '../../src/models/SlotChangeRequest.js';
import StudentSchedule from '../../src/models/StudentSchedule.js';
import User from '../../src/models/User.js';
import { processAdvisingSchedule } from '../../src/controllers/scheduleActivityController.js';

const id = () => String(new mongoose.Types.ObjectId());
const staffId = id();

// A course with a published offering and its one lecture assigned, so the schedule has no validation issues.
function validCourse() {
  const lecture = { _id: id(), type: 'lecture', groupNumber: '1', day: 'Sunday', startTime: '08:30', endTime: '10:00', maximumCapacity: 30, assignedStudentCount: 1 };
  return {
    course: { _id: id(), code: 'CSEN701', creditHours: 3, prerequisites: [] }, slots: [lecture._id], reservedSlots: [lecture._id],
    offering: { isPublished: true, term: 'T1', slots: [lecture] }
  };
}

// Replaces the database calls. Returns what the controller tried to write.
function mockDatabase({ status = 'ready_for_student_review', courses = [validCourse()], pendingSlotChanges = 0, pendingRemovals = 0, pendingExtraHours = 0, awaitingPayment = 0, advisor = staffId, written = true } = {}) {
  const student = { _id: id(), fullName: 'Test Student', role: 'advising_student', student: { studentId: '61-1001', currentSemester: 5, gpa: 2, assignedAdvisor: advisor } };
  const schedule = { _id: id(), student, term: 'T1', status, courses, updatedAt: new Date('2026-11-01'), populate: async () => schedule };
  const calls = { update: null };
  mock.method(StudentSchedule, 'findById', () => ({ populate: async () => schedule }));
  mock.method(User, 'findById', () => ({ select: () => ({ lean: async () => student }) }));
  mock.method(AcademicRecord, 'find', () => ({ populate: () => ({ lean: async () => [] }) }));
  mock.method(MandatoryCourseRemoval, 'find', () => ({ distinct: async () => [] }));
  mock.method(MandatoryCourseRemoval, 'countDocuments', async () => pendingRemovals);
  mock.method(SlotChangeRequest, 'countDocuments', async () => pendingSlotChanges);
  calls.extraHoursFilters = [];
  mock.method(ExtraHoursRequest, 'countDocuments', async (filter) => {
    calls.extraHoursFilters.push(filter);
    return filter.decision === 'pending' ? pendingExtraHours : awaitingPayment;
  });
  mock.method(ExtraHoursRequest, 'find', () => ({ select: () => ({ lean: async () => [] }) }));
  mock.method(StudentSchedule, 'findOneAndUpdate', async (filter, change) => {
    calls.update = { filter, change };
    return written ? { _id: schedule._id, status: 'processed', scheduleVersion: 1 } : null;
  });
  return { schedule, calls };
}

const response = () => ({ statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } });
async function callProcess(role = 'coordinator') {
  const res = response();
  await processAdvisingSchedule({ params: { scheduleId: id() }, user: { _id: staffId, role } }, res, (error) => { throw error; });
  return res;
}
const codes = (res) => res.body.blockers.map((blocker) => blocker.code);

describe('Req 81 process a valid advising schedule', () => {
  afterEach(() => mock.restoreAll());

  it('processes a reviewed, valid schedule with a conditional write', async () => {
    const { schedule, calls } = mockDatabase();
    const res = await callProcess();
    assert.equal(res.statusCode, 200);
    assert.match(res.body.message, /Test Student's schedule is processed/);
    assert.equal(calls.update.filter.status, 'ready_for_student_review');
    assert.equal(calls.update.filter.updatedAt, schedule.updatedAt);
    assert.equal(calls.update.change.$set.status, 'processed');
  });

  it('is blocked while a slot-change request is Pending', async () => {
    const { calls } = mockDatabase({ pendingSlotChanges: 2 });
    const res = await callProcess();
    assert.equal(res.statusCode, 409);
    assert.deepEqual(codes(res), ['pending_slot_change']);
    assert.match(res.body.message, /2 slot-change requests are still Pending/);
    assert.equal(calls.update, null);
  });

  it('is blocked while a required approval is unresolved', async () => {
    const res = (mockDatabase({ pendingRemovals: 1 }), await callProcess());
    assert.equal(res.statusCode, 409);
    assert.deepEqual(codes(res), ['pending_approval']);
  });

  it('is blocked while the schedule has validation issues', async () => {
    const res = (mockDatabase({ courses: [] }), await callProcess());
    assert.equal(res.statusCode, 409);
    assert.deepEqual(codes(res), ['validation_issues']);
  });

  it('is blocked for a draft that was never marked Ready for Student Review', async () => {
    const res = (mockDatabase({ status: 'draft' }), await callProcess());
    assert.equal(res.statusCode, 409);
    assert.deepEqual(codes(res), ['not_ready_for_review']);
  });

  it('is blocked while an extra-hours request waits for Coordinator approval', async () => {
    const { calls } = mockDatabase({ pendingExtraHours: 1 });
    const res = await callProcess();
    assert.equal(res.statusCode, 409);
    assert.deepEqual(codes(res), ['pending_extra_hours_approval']);
    assert.equal(calls.update, null);
    // Only the student's active requests for this schedule's term count.
    assert.ok(calls.extraHoursFilters.every((filter) => filter.term === 'T1' && filter.active === true));
  });

  it('is blocked while an approved extra-hours request waits for the payment choice', async () => {
    const { calls } = mockDatabase({ awaitingPayment: 1 });
    const res = await callProcess();
    assert.equal(res.statusCode, 409);
    assert.deepEqual(codes(res), ['awaiting_payment_choice']);
    const paymentFilter = calls.extraHoursFilters.find((filter) => filter.decision === 'approved');
    assert.deepEqual(paymentFilter.settlementStatus.$in, ['awaiting_payment_choice', 'failed', 'cancelled']);
  });

  it('lists every blocker at once', async () => {
    const res = (mockDatabase({ status: 'draft', courses: [], pendingSlotChanges: 1, pendingRemovals: 1, pendingExtraHours: 1, awaitingPayment: 1 }), await callProcess());
    assert.deepEqual(codes(res), ['not_ready_for_review', 'validation_issues', 'pending_slot_change', 'pending_approval', 'pending_extra_hours_approval', 'awaiting_payment_choice']);
    assert.match(res.body.message, /6 things still need attention/);
  });

  it('refuses a schedule that is already processed', async () => {
    const { calls } = mockDatabase({ status: 'processed' });
    const res = await callProcess();
    assert.equal(res.statusCode, 409);
    assert.equal(calls.update, null);
  });

  it('asks to check again when the schedule changed during the checks', async () => {
    mockDatabase({ written: false });
    const res = await callProcess();
    assert.equal(res.statusCode, 409);
    assert.match(res.body.message, /changed while it was being checked/);
  });

  it('lets only the assigned Advisor or a Coordinator process', async () => {
    mockDatabase({ advisor: id() });
    assert.equal((await callProcess('advisor')).statusCode, 403);
    mock.restoreAll();
    mockDatabase();
    assert.equal((await callProcess('administrator')).statusCode, 403);
  });
});
