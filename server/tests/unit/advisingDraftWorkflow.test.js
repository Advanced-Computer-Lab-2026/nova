import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { afterEach, describe, it, mock } from 'node:test';
import AcademicRecord from '../../src/models/AcademicRecord.js';
import MandatoryCourseRemoval from '../../src/models/MandatoryCourseRemoval.js';
import StudentSchedule from '../../src/models/StudentSchedule.js';
import User from '../../src/models/User.js';
import { getScheduleValidation, markScheduleReady, saveDraft } from '../../src/controllers/advisingDraftWorkflowController.js';
import { findDraftValidationIssues, IssueCategory, summarizeIssues } from '../../src/services/scheduleValidationService.js';
import app from '../../src/app.js';

const id = () => String(new mongoose.Types.ObjectId());
const slot = (type, day, startTime, endTime, extra = {}) => ({ id: id(), type, groupNumber: '1', day, startTime, endTime, maximumCapacity: 30, assignedStudentCount: 5, ...extra });

// A valid course: published offering of the right term, every type assigned, seats reserved.
function validCourse(code, slots, extra = {}) {
  return {
    courseId: id(), code, creditHours: 3, prerequisites: [], slotIds: slots.map((s) => s.id), reservedSlotIds: slots.map((s) => s.id),
    offering: { isPublished: true, termId: 'T1', slots }, ...extra
  };
}
const base = { termId: 'T1', allowance: { allowedHours: 12 } };
const categories = (result) => result.issues.map((item) => item.category);

describe('Req 79 validation issues', () => {
  it('finds no issues in a complete, valid schedule', () => {
    const result = findDraftValidationIssues({ ...base, courses: [validCourse('CSEN 701', [slot('lecture', 'Sunday', '08:30', '10:00'), slot('lab', 'Monday', '08:30', '10:00')])] });
    assert.deepEqual(result.issues, []);
  assert.deepEqual(result.creditHours, { selected: 3, allowed: 12, approvedExtra: 0, limit: 12, remaining: 9 });
  });

  it('reports an empty schedule', () => {
    assert.deepEqual(categories(findDraftValidationIssues({ ...base, courses: [] })), [IssueCategory.COURSES]);
  });

  it('reports mandatory courses that are not in the schedule', () => {
    const course = validCourse('CSEN 701', [slot('lecture', 'Sunday', '08:30', '10:00')]);
    const result = findDraftValidationIssues({ ...base, courses: [course], mandatoryCourses: [{ courseId: id(), code: 'MATH 301' }, { courseId: course.courseId, code: 'CSEN 701' }] });
    assert.deepEqual(result.issues.map((item) => item.message), ['MATH 301 is mandatory for this student and is not in the schedule.']);
  });

  it('reports prerequisites that were not completed', () => {
    const prerequisite = { id: id(), code: 'CSEN 401' };
    const course = validCourse('CSEN 701', [slot('lecture', 'Sunday', '08:30', '10:00')], { prerequisites: [prerequisite] });
    assert.deepEqual(categories(findDraftValidationIssues({ ...base, courses: [course] })), [IssueCategory.PREREQUISITE]);
    assert.deepEqual(findDraftValidationIssues({ ...base, courses: [course], completedCourseIds: new Set([prerequisite.id]) }).issues, []);
  });

  it('reports unpublished, missing and wrong-term offerings', () => {
    const lecture = slot('lecture', 'Sunday', '08:30', '10:00');
    const unpublished = validCourse('A 101', [lecture]);
    unpublished.offering.isPublished = false;
    const wrongTerm = validCourse('B 101', [slot('lecture', 'Monday', '08:30', '10:00')]);
    wrongTerm.offering.termId = 'T0';
    const missing = validCourse('C 101', []);
    missing.offering = null;
    const result = findDraftValidationIssues({ ...base, courses: [unpublished, wrongTerm, missing] });
    assert.deepEqual(categories(result), [IssueCategory.OFFERING, IssueCategory.OFFERING, IssueCategory.OFFERING]);
  });

  it('reports each missing lecture, tutorial or lab slot', () => {
    const offered = [slot('lecture', 'Sunday', '08:30', '10:00'), slot('tutorial', 'Monday', '08:30', '10:00'), slot('lab', 'Tuesday', '08:30', '10:00')];
    const course = validCourse('CSEN 701', [offered[0]]);
    course.offering.slots = offered;
    const messages = findDraftValidationIssues({ ...base, courses: [course] }).issues.map((item) => item.message);
    assert.deepEqual(messages, ['CSEN 701: no tutorial slot is assigned.', 'CSEN 701: no lab slot is assigned.']);
  });

  it('blocks a draft that mixes groups for the same course component', () => {
    const tutorialA = slot('tutorial', 'Monday', '08:30', '09:30', { groupNumber: 'T1' });
    const tutorialB = slot('tutorial', 'Tuesday', '08:30', '09:30', { groupNumber: 'T2' });
    const course = validCourse('CSEN 701', [tutorialA, tutorialB]);
    const result = findDraftValidationIssues({ ...base, courses: [course] });
    assert.ok(result.issues.some((item) => /more than one tutorial group/.test(item.message)));
  });

  it('reports a group that meets twice a week when only one of its sessions is assigned', () => {
    const labFirst = slot('lab', 'Sunday', '10:00', '11:30');
    const labSecond = slot('lab', 'Sunday', '11:45', '13:15');
    const lecture = slot('lecture', 'Monday', '08:30', '10:00');
    const course = validCourse('CSEN 903', [lecture, labFirst]);
    course.offering.slots = [lecture, labFirst, labSecond, slot('lab', 'Tuesday', '08:30', '10:00', { groupNumber: '2' })];
    const result = findDraftValidationIssues({ ...base, courses: [course] });
    assert.deepEqual(result.issues.map((item) => item.message), ['CSEN 903: lab group 1 meets 2 times a week, but only 1 of its sessions is assigned. Also assign Sunday 11:45.']);
    assert.deepEqual(categories(result), [IssueCategory.SLOT]);
    assert.equal(result.issues[0].severity, 'blocking');
  });

  it('accepts a group that meets twice a week when both sessions are assigned', () => {
    const labFirst = slot('lab', 'Sunday', '10:00', '11:30');
    const labSecond = slot('lab', 'Sunday', '11:45', '13:15');
    const course = validCourse('CSEN 903', [labFirst, labSecond]);
    course.offering.slots = [labFirst, labSecond, slot('lab', 'Tuesday', '08:30', '10:00', { groupNumber: '2' })];
    assert.deepEqual(findDraftValidationIssues({ ...base, courses: [course] }).issues, []);
  });

  it('reports timetable clashes between courses', () => {
    const a = validCourse('A 101', [slot('lecture', 'Sunday', '08:30', '10:00')]);
    const b = validCourse('B 101', [slot('lecture', 'Sunday', '09:00', '10:30')]);
    const c = validCourse('C 101', [slot('lecture', 'Sunday', '10:00', '11:00')]);
    const result = findDraftValidationIssues({ ...base, courses: [a, b, c] });
    assert.deepEqual(result.issues.map((item) => item.message), ['Time clash on Sunday: A 101 lecture and B 101 lecture.', 'Time clash on Sunday: B 101 lecture and C 101 lecture.']);
  });

  it('reports over-capacity slots and slots without a seat reservation', () => {
    const full = slot('lecture', 'Sunday', '08:30', '10:00', { assignedStudentCount: 31 });
    const unreserved = slot('lab', 'Monday', '08:30', '10:00');
    const course = validCourse('CSEN 701', [full, unreserved]);
    course.reservedSlotIds = [full.id];
    assert.deepEqual(categories(findDraftValidationIssues({ ...base, courses: [course] })), [IssueCategory.CAPACITY, IssueCategory.CAPACITY]);
  });

  it('compares credit hours with the allowance plus approved extra hours; first-year has no limit', () => {
    const courses = [1, 2, 3, 4, 5].map((n) => validCourse(`C ${n}`, [slot('lecture', 'Sunday', `0${n}:00`, `0${n}:30`)]));
    assert.deepEqual(categories(findDraftValidationIssues({ ...base, courses, allowance: { allowedHours: 12 } })), [IssueCategory.CREDIT_HOURS]);
    assert.deepEqual(findDraftValidationIssues({ ...base, courses, allowance: { allowedHours: 12 }, approvedExtraHours: 3 }).issues, []);
    assert.deepEqual(findDraftValidationIssues({ ...base, courses, allowance: { allowedHours: null } }).issues, []);
  });

  it('summarizes issues by category', () => {
    const summary = summarizeIssues([{ category: 'timetable_clash' }, { category: 'timetable_clash' }, { category: 'capacity' }]);
    assert.deepEqual(summary.map((entry) => [entry.category, entry.count]), [['timetable_clash', 2], ['capacity', 1]]);
  });
});

// --- Controllers, with the database calls replaced ---
const studentId = '61-1001';
const staffId = id();
const response = () => ({ statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } });
const lean = (value) => ({ select: () => ({ lean: async () => value }) });

function mockSchedule({ status = 'draft', courses = [], advisor = staffId } = {}) {
  const student = { _id: id(), fullName: 'Test Student', role: 'advising_student', student: { studentId, currentSemester: 5, gpa: 2, assignedAdvisor: advisor } };
  const schedule = { _id: id(), student: student._id, term: 'T1', status, courses, updatedAt: new Date('2026-11-01'), populate: async () => schedule };
  mock.method(User, 'findOne', () => lean(student));
  mock.method(StudentSchedule, 'findOne', async () => schedule);
  mock.method(AcademicRecord, 'find', () => ({ populate: () => ({ lean: async () => [] }) }));
  mock.method(MandatoryCourseRemoval, 'find', () => ({ distinct: async () => [] }));
  return { student, schedule };
}
const request = (role = 'coordinator') => ({ params: { studentId, scheduleId: id() }, user: { _id: staffId, role } });
const throwing = (error) => { throw error; };

describe('Reqs 74 and 80 actions', () => {
  afterEach(() => mock.restoreAll());

  it('Req 79: returns the issues of an incomplete draft', async () => {
    mockSchedule();
    const res = response();
    await getScheduleValidation(request(), res, throwing);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.isValid, false);
    assert.equal(res.body.issues[0].category, IssueCategory.COURSES);
  });

  it('Req 79: refuses a processed schedule', async () => {
    mockSchedule({ status: 'processed' });
    const res = response();
    await getScheduleValidation(request(), res, throwing);
    assert.equal(res.statusCode, 409);
  });

  it('an advisor cannot work on a student who is not assigned to them', async () => {
    mockSchedule({ advisor: id() });
    const res = response();
    await markScheduleReady(request('advisor'), res, throwing);
    assert.equal(res.statusCode, 403);
  });

  it('Req 80: does not mark an incomplete schedule ready and lists the issues', async () => {
    mockSchedule();
    const update = mock.method(StudentSchedule, 'findOneAndUpdate', async () => { throw new Error('must not update'); });
    const res = response();
    await markScheduleReady(request(), res, throwing);
    assert.equal(res.statusCode, 409);
    assert.equal(update.mock.callCount(), 0);
    assert.ok(res.body.issues.length > 0);
  });

  it('Req 80: refuses a schedule that is already ready or processed', async () => {
    for (const status of ['ready_for_student_review', 'processed']) {
      mockSchedule({ status });
      const res = response();
      await markScheduleReady(request(), res, throwing);
      assert.equal(res.statusCode, 409, status);
      mock.restoreAll();
    }
  });

  it('Req 80: marks a valid schedule ready with a conditional write on the draft', async () => {
    const lecture = { _id: id(), type: 'lecture', groupNumber: '1', day: 'Sunday', startTime: '08:30', endTime: '10:00', maximumCapacity: 30, assignedStudentCount: 1 };
    const entry = {
      course: { _id: id(), code: 'CSEN701', creditHours: 3, prerequisites: [] }, slots: [lecture._id], reservedSlots: [lecture._id],
      offering: { isPublished: true, term: 'T1', slots: [lecture] }
    };
    const { schedule } = mockSchedule({ courses: [entry] });
    let filter; let change;
    mock.method(StudentSchedule, 'findOneAndUpdate', async (f, c) => { filter = f; change = c; return { _id: schedule._id, status: 'ready_for_student_review' }; });
    const res = response();
    await markScheduleReady(request(), res, throwing);
    assert.equal(res.statusCode, 200);
    assert.equal(filter.status, 'draft');
    assert.equal(filter.updatedAt, schedule.updatedAt);
    assert.equal(change.$set.status, 'ready_for_student_review');
  });

  it('Req 80: asks to check again when the schedule changed during validation', async () => {
    const lecture = { _id: id(), type: 'lecture', groupNumber: '1', day: 'Sunday', startTime: '08:30', endTime: '10:00', maximumCapacity: 30, assignedStudentCount: 1 };
    mockSchedule({ courses: [{ course: { _id: id(), code: 'CSEN701', creditHours: 3, prerequisites: [] }, slots: [lecture._id], reservedSlots: [lecture._id], offering: { isPublished: true, term: 'T1', slots: [lecture] } }] });
    mock.method(StudentSchedule, 'findOneAndUpdate', async () => null);
    const res = response();
    await markScheduleReady(request(), res, throwing);
    assert.equal(res.statusCode, 409);
  });

  it('Req 74: saves an incomplete draft and reports what is left', async () => {
    const { schedule } = mockSchedule();
    let change;
    mock.method(StudentSchedule, 'findOneAndUpdate', async (f, c) => { change = c; return { ...schedule, draftSavedAt: c.$set.draftSavedAt }; });
    const res = response();
    await saveDraft(request(), res, throwing);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.isComplete, false);
    assert.ok(res.body.issueCount > 0);
    assert.equal(String(change.$set.draftSavedBy), String(staffId));
  });

  it('Req 74: only a draft can be saved', async () => {
    mockSchedule({ status: 'ready_for_student_review' });
    const res = response();
    await saveDraft(request(), res, throwing);
    assert.equal(res.statusCode, 409);
  });

  it('the new routes require a login', async () => {
    const server = app.listen(0);
    try {
      const { port } = server.address();
      const paths = [['GET', '/drafts'], ['POST', '/students/61-1001/abc/save'], ['GET', '/students/61-1001/abc/validation'], ['POST', '/students/61-1001/abc/ready']];
      for (const [method, path] of paths) {
        const result = await fetch(`http://127.0.0.1:${port}/api/schedules${path}`, { method });
        assert.equal(result.status, 401, `${method} ${path}`);
      }
    } finally {
      server.close();
    }
  });
});
