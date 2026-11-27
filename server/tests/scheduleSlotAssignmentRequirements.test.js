// Req 76 and reservation-release integration tests. Requires a running seeded API
// and a MongoDB replica set: node --env-file=.env --test tests/scheduleSlotAssignmentRequirements.test.js
import { after, afterEach, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { applyMongoDnsServers } from '../src/config/db.js';
import AcademicTerm from '../src/models/AcademicTerm.js';
import Course from '../src/models/Course.js';
import CourseOffering from '../src/models/CourseOffering.js';
import StudentSchedule from '../src/models/StudentSchedule.js';
import User from '../src/models/User.js';
import { reconcileScheduleCapacity } from '../src/services/scheduleCapacityService.js';

const API = process.env.API_URL ?? `http://localhost:${process.env.PORT ?? 5000}/api`;
const PASSWORD = process.env.SEED_PASSWORD ?? 'Nova@2026';

async function call(method, path, { token, body } = {}) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: response.status, data: await response.json().catch(() => ({})) };
}

async function login(email) {
  const result = await call('POST', '/auth/login', { body: { email, password: PASSWORD } });
  assert.equal(result.status, 200, `Could not log in ${email}; make sure the seed is loaded.`);
  return result.data.token;
}

describe('Requirement 76: assign course slots to an advising draft', () => {
  let advisor;
  let coordinator;
  let normalStudent;
  let fixture;

  before(async () => {
    advisor = await login('advisor2.nova@guc.edu.eg');
    coordinator = await login('coordinator.nova@guc.edu.eg');
    normalStudent = await login('student02.nova@student.guc.edu.eg');
    if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required to run Req 76 integration tests.');
    applyMongoDnsServers();
    await mongoose.connect(process.env.MONGO_URI, { dbName: process.env.DB_NAME || 'nova' });

    const term = await AcademicTerm.findOne({ season: { $in: ['winter', 'spring', 'summer'] } }).sort({ startDate: -1 }).lean();
    assert.ok(term, 'Seed data must include a Winter, Spring or Summer academic term.');
    const suffix = `${Date.now()}${Math.floor(Math.random() * 1000)}`;
    const course = await Course.create({
      code: `R76${suffix}`,
      name: 'Req 76 assignment test course',
      creditHours: 3,
      courseType: 'core',
      facultyOrMajor: ['CSEN'],
      recommendedSemester: 5,
      offeringSeasons: [term.season],
      prerequisites: []
    });
    const offering = await CourseOffering.create({
      course: course._id,
      term: term._id,
      isPublished: true,
      eligibleGroups: [{ major: 'CSEN', semester: 5 }],
      slots: [
        { type: 'lecture', groupNumber: 'L1', day: 'Sunday', startTime: '09:00', endTime: '10:00', room: 'R76-L', maximumCapacity: 1, assignedStudentCount: 0 },
        { type: 'lecture', groupNumber: 'L2', day: 'Sunday', startTime: '09:30', endTime: '10:30', room: 'R76-L2', maximumCapacity: 2, assignedStudentCount: 0 },
        { type: 'lecture', groupNumber: 'L3', day: 'Tuesday', startTime: '09:00', endTime: '10:00', room: 'R76-L3', maximumCapacity: 2, assignedStudentCount: 0 },
        { type: 'tutorial', groupNumber: 'T1', day: 'Sunday', startTime: '10:00', endTime: '11:00', room: 'R76-T', maximumCapacity: 2, assignedStudentCount: 0 },
        { type: 'tutorial', groupNumber: 'T1', day: 'Tuesday', startTime: '12:00', endTime: '13:00', room: 'R76-T2', maximumCapacity: 2, assignedStudentCount: 0 },
        { type: 'tutorial', groupNumber: 'T2', day: 'Monday', startTime: '10:00', endTime: '11:00', room: 'R76-T2', maximumCapacity: 2, assignedStudentCount: 0 },
        { type: 'tutorial', groupNumber: 'T2', day: 'Wednesday', startTime: '10:00', endTime: '11:00', room: 'R76-T3', maximumCapacity: 2, assignedStudentCount: 0 },
        { type: 'lab', groupNumber: 'B1', day: 'Monday', startTime: '09:00', endTime: '10:00', room: 'R76-B', maximumCapacity: 2, assignedStudentCount: 0 },
        { type: 'lab', groupNumber: 'B1', day: 'Tuesday', startTime: '09:00', endTime: '10:00', room: 'R76-B3', maximumCapacity: 2, assignedStudentCount: 0 },
        { type: 'lab', groupNumber: 'B2', day: 'Sunday', startTime: '09:30', endTime: '10:30', room: 'R76-B2', maximumCapacity: 2, assignedStudentCount: 0 },
        { type: 'lab', groupNumber: 'B2', day: 'Wednesday', startTime: '09:00', endTime: '10:00', room: 'R76-B4', maximumCapacity: 2, assignedStudentCount: 0 }
      ]
    });

    const createStudent = (index) => User.create({
      fullName: `Req 76 Test Student ${index}`,
      email: `req76-${suffix}-${index}@student.guc.edu.eg`,
      passwordHash: 'not-used-by-tests',
      role: 'advising_student',
      isActive: true,
      student: { studentId: `R76-${suffix}-${index}`, major: 'CS', currentSemester: 5, gpa: 2.0 }
    });
    const [studentA, studentB, studentEmpty, studentWrong] = await Promise.all([1, 2, 3, 4].map(createStudent));

    const createSchedule = (student, courses) => StudentSchedule.create({
      student: student._id,
      term: term._id,
      status: 'draft',
      courses
    });
    const validCourseEntry = { course: course._id, offering: offering._id, slots: [], reservedSlots: [] };
    const [scheduleA, scheduleB, scheduleEmpty, scheduleWrong] = await Promise.all([
      createSchedule(studentA, [validCourseEntry]),
      createSchedule(studentB, [validCourseEntry]),
      createSchedule(studentEmpty, []),
      createSchedule(studentWrong, [{ course: course._id, offering: new mongoose.Types.ObjectId(), slots: [], reservedSlots: [] }])
    ]);
    const initialSchedules = await StudentSchedule.find({ _id: { $in: [scheduleA._id, scheduleB._id, scheduleEmpty._id, scheduleWrong._id] } }).lean();

    fixture = {
      suffix,
      courseId: String(course._id),
      offeringId: String(offering._id),
      studentA: studentA.student.studentId,
      studentB: studentB.student.studentId,
      studentEmpty: studentEmpty.student.studentId,
      studentWrong: studentWrong.student.studentId,
      scheduleA: String(scheduleA._id),
      scheduleB: String(scheduleB._id),
      scheduleEmpty: String(scheduleEmpty._id),
      scheduleWrong: String(scheduleWrong._id),
      initialCourses: Object.fromEntries(initialSchedules.map((schedule) => [String(schedule._id), schedule.courses])),
      initialStatuses: Object.fromEntries(initialSchedules.map((schedule) => [String(schedule._id), schedule.status])),
      lectureId: String(offering.slots.find((slot) => slot.type === 'lecture')._id),
      overlappingLectureId: String(offering.slots.find((slot) => slot.groupNumber === 'L2')._id),
      replacementLectureId: String(offering.slots.find((slot) => slot.groupNumber === 'L3')._id),
      tutorialId: String(offering.slots.find((slot) => slot.type === 'tutorial')._id),
      tutorialSecondSessionId: String(offering.slots.find((slot) => slot.type === 'tutorial' && slot.day === 'Tuesday')._id),
      secondTutorialId: String(offering.slots.find((slot) => slot.groupNumber === 'T2')._id),
      secondTutorialSessionId: String(offering.slots.find((slot) => slot.groupNumber === 'T2' && slot.day === 'Wednesday')._id),
      nonOverlappingLabId: String(offering.slots.find((slot) => slot.groupNumber === 'B1')._id),
      nonOverlappingLabSecondSessionId: String(offering.slots.find((slot) => slot.groupNumber === 'B1' && slot.day === 'Tuesday')._id),
      overlappingLabId: String(offering.slots.find((slot) => slot.groupNumber === 'B2')._id),
      overlappingLabSecondSessionId: String(offering.slots.find((slot) => slot.groupNumber === 'B2' && slot.day === 'Wednesday')._id),
      baseline: Object.fromEntries(offering.slots.map((slot) => [String(slot._id), slot.assignedStudentCount]))
    };
  });

  afterEach(async () => {
    if (!fixture) return;
    for (const scheduleId of [fixture.scheduleA, fixture.scheduleB, fixture.scheduleEmpty, fixture.scheduleWrong]) {
      await StudentSchedule.updateOne({ _id: scheduleId }, {
        $set: { courses: fixture.initialCourses[scheduleId], status: fixture.initialStatuses[scheduleId] }
      });
    }
    for (const [slotId, assignedStudentCount] of Object.entries(fixture.baseline)) {
      await CourseOffering.updateOne(
        { _id: fixture.offeringId, 'slots._id': slotId },
        { $set: { 'slots.$.assignedStudentCount': assignedStudentCount } }
      );
    }
  });

  after(async () => {
    if (fixture) {
      await StudentSchedule.deleteMany({ _id: { $in: [fixture.scheduleA, fixture.scheduleB, fixture.scheduleEmpty, fixture.scheduleWrong] } });
      await User.deleteMany({ 'student.studentId': { $regex: `^R76-${fixture.suffix}-` } });
      await CourseOffering.deleteOne({ _id: fixture.offeringId });
      await Course.deleteOne({ _id: fixture.courseId });
    }
    if (mongoose.connection.readyState) await mongoose.disconnect();
  });

  const base = (studentId, scheduleId) => `/schedules/students/${encodeURIComponent(studentId)}/${scheduleId}/courses/${fixture.courseId}`;
  const options = (studentId, scheduleId) => call('GET', `${base(studentId, scheduleId)}/slot-options`, { token: advisor });
  const assign = (studentId, scheduleId, slotIds, token = advisor) => call('POST', `${base(studentId, scheduleId)}/slots`, { token, body: { slotIds } });
  const change = (studentId, scheduleId, slotId, replacementSlotId, token = advisor) => call(
    'PUT', `${base(studentId, scheduleId)}/slots/${slotId}`, { token, body: { replacementSlotId } }
  );

  it('provides published slot options and assigns multiple selected slots atomically', async () => {
    const listed = await options(fixture.studentA, fixture.scheduleA);
    assert.equal(listed.status, 200, JSON.stringify(listed.data));
    assert.equal(listed.data.slots.length, 11);
    assert.equal(listed.data.slots.find((slot) => slot.slotId === fixture.lectureId).remainingCapacity, 1);

    const result = await assign(fixture.studentA, fixture.scheduleA, [fixture.lectureId, fixture.tutorialId]);
    assert.equal(result.status, 200, JSON.stringify(result.data));
    assert.deepEqual(result.data.schedule.courses[0].slots.map((slot) => slot.slotId).sort(), [fixture.lectureId, fixture.tutorialId].sort());
    const schedule = await StudentSchedule.findById(fixture.scheduleA).lean();
    assert.deepEqual(schedule.courses[0].reservedSlots.map(String).sort(), [fixture.lectureId, fixture.tutorialId].sort());
    const offering = await CourseOffering.findById(fixture.offeringId).lean();
    assert.equal(offering.slots.find((slot) => String(slot._id) === fixture.lectureId).assignedStudentCount, 1);
    assert.equal(offering.slots.find((slot) => String(slot._id) === fixture.tutorialId).assignedStudentCount, 1);
  });

  it('rejects a second tutorial group, including concurrent assignments to one schedule', async () => {
    const results = await Promise.all([
      assign(fixture.studentA, fixture.scheduleA, [fixture.tutorialId], advisor),
      assign(fixture.studentA, fixture.scheduleA, [fixture.secondTutorialId], coordinator)
    ]);
    assert.deepEqual(results.map(result => result.status).sort(), [200, 409]);
    const schedule = await StudentSchedule.findById(fixture.scheduleA).lean();
    const offering = await CourseOffering.findById(fixture.offeringId);
    const slots = schedule.courses[0].slots.map(id => offering.slots.id(id)).filter(Boolean);
    assert.equal(new Set(slots.filter(Boolean).filter(slot => slot.type === 'tutorial').map(slot => slot.groupNumber)).size, 1);
  });

  it('replaces all weekly tutorial sessions with the selected group atomically', async () => {
    const assigned = await assign(fixture.studentA, fixture.scheduleA, [fixture.tutorialId, fixture.tutorialSecondSessionId]);
    assert.equal(assigned.status, 200, JSON.stringify(assigned.data));
    const result = await change(fixture.studentA, fixture.scheduleA, fixture.tutorialId, fixture.secondTutorialId);
    assert.equal(result.status, 200, JSON.stringify(result.data));
    assert.equal(result.data.changed.fromSlots.length, 2);
    assert.equal(result.data.changed.toSlots.length, 2);
    const schedule = await StudentSchedule.findById(fixture.scheduleA).lean();
    assert.deepEqual(schedule.courses[0].slots.map(String).sort(), [fixture.secondTutorialId, fixture.secondTutorialSessionId].sort());
    assert.deepEqual(schedule.courses[0].reservedSlots.map(String).sort(), [fixture.secondTutorialId, fixture.secondTutorialSessionId].sort());
    const offering = await CourseOffering.findById(fixture.offeringId).lean();
    for (const id of [fixture.tutorialId, fixture.tutorialSecondSessionId]) assert.equal(offering.slots.find((item) => String(item._id) === id).assignedStudentCount, 0);
    for (const id of [fixture.secondTutorialId, fixture.secondTutorialSessionId]) assert.equal(offering.slots.find((item) => String(item._id) === id).assignedStudentCount, 1);
  });

  it('replaces all weekly lab sessions and rolls back if any replacement session has no capacity', async () => {
    const assigned = await assign(fixture.studentA, fixture.scheduleA, [fixture.nonOverlappingLabId, fixture.nonOverlappingLabSecondSessionId]);
    assert.equal(assigned.status, 200, JSON.stringify(assigned.data));
    await CourseOffering.updateOne(
      { _id: fixture.offeringId, 'slots._id': fixture.overlappingLabSecondSessionId },
      { $set: { 'slots.$.assignedStudentCount': 2 } }
    );
    const failed = await change(fixture.studentA, fixture.scheduleA, fixture.nonOverlappingLabId, fixture.overlappingLabId);
    assert.equal(failed.status, 409);
    let schedule = await StudentSchedule.findById(fixture.scheduleA).lean();
    assert.deepEqual(schedule.courses[0].slots.map(String).sort(), [fixture.nonOverlappingLabId, fixture.nonOverlappingLabSecondSessionId].sort());
    let offering = await CourseOffering.findById(fixture.offeringId).lean();
    assert.equal(offering.slots.find((item) => String(item._id) === fixture.nonOverlappingLabId).assignedStudentCount, 1);
    assert.equal(offering.slots.find((item) => String(item._id) === fixture.overlappingLabId).assignedStudentCount, 0);

    await CourseOffering.updateOne(
      { _id: fixture.offeringId, 'slots._id': fixture.overlappingLabSecondSessionId },
      { $set: { 'slots.$.assignedStudentCount': 0 } }
    );
    const result = await change(fixture.studentA, fixture.scheduleA, fixture.nonOverlappingLabId, fixture.overlappingLabId);
    assert.equal(result.status, 200, JSON.stringify(result.data));
    schedule = await StudentSchedule.findById(fixture.scheduleA).lean();
    assert.deepEqual(schedule.courses[0].slots.map(String).sort(), [fixture.overlappingLabId, fixture.overlappingLabSecondSessionId].sort());
    offering = await CourseOffering.findById(fixture.offeringId).lean();
    for (const id of [fixture.nonOverlappingLabId, fixture.nonOverlappingLabSecondSessionId]) assert.equal(offering.slots.find((item) => String(item._id) === id).assignedStudentCount, 0);
    for (const id of [fixture.overlappingLabId, fixture.overlappingLabSecondSessionId]) assert.equal(offering.slots.find((item) => String(item._id) === id).assignedStudentCount, 1);
  });

  it('reconciles unmarked Draft and review-ready assignments idempotently', async () => {
    await StudentSchedule.updateOne(
      { _id: fixture.scheduleA, 'courses.course': fixture.courseId },
      { $set: { 'courses.$.slots': [fixture.lectureId], 'courses.$.reservedSlots': [] } }
    );
    await StudentSchedule.updateOne(
      { _id: fixture.scheduleB, 'courses.course': fixture.courseId },
      { $set: { status: 'ready_for_student_review', 'courses.$.slots': [fixture.tutorialId], 'courses.$.reservedSlots': [] } }
    );

    const preview = await reconcileScheduleCapacity({ offeringIds: [fixture.offeringId], dryRun: true });
    assert.equal(preview.counterUpdates.length, 2);
    assert.equal(preview.markerSchedulesUpdated, 2);
    let offering = await CourseOffering.findById(fixture.offeringId).lean();
    assert.equal(offering.slots.find((slot) => String(slot._id) === fixture.lectureId).assignedStudentCount, 0);

    const applied = await reconcileScheduleCapacity({ offeringIds: [fixture.offeringId] });
    assert.equal(applied.counterUpdates.length, 2);
    offering = await CourseOffering.findById(fixture.offeringId).lean();
    assert.equal(offering.slots.find((slot) => String(slot._id) === fixture.lectureId).assignedStudentCount, 1);
    assert.equal(offering.slots.find((slot) => String(slot._id) === fixture.tutorialId).assignedStudentCount, 1);
    const scheduleA = await StudentSchedule.findById(fixture.scheduleA).lean();
    const scheduleB = await StudentSchedule.findById(fixture.scheduleB).lean();
    assert.deepEqual(scheduleA.courses[0].reservedSlots.map(String), [fixture.lectureId]);
    assert.deepEqual(scheduleB.courses[0].reservedSlots.map(String), [fixture.tutorialId]);

    await StudentSchedule.updateOne({ _id: fixture.scheduleA }, { $set: { status: 'ready_for_student_review' } });
    const repeated = await reconcileScheduleCapacity({ offeringIds: [fixture.offeringId] });
    assert.equal(repeated.counterUpdates.length, 0);
    assert.equal(repeated.markerSchedulesUpdated, 0);
    offering = await CourseOffering.findById(fixture.offeringId).lean();
    assert.equal(offering.slots.find((slot) => String(slot._id) === fixture.lectureId).assignedStudentCount, 1);

    await StudentSchedule.updateOne({ _id: fixture.scheduleA }, { $set: { status: 'processed' } });
    const processed = await reconcileScheduleCapacity({ offeringIds: [fixture.offeringId] });
    assert.equal(processed.counterUpdates.length, 0);
    offering = await CourseOffering.findById(fixture.offeringId).lean();
    assert.equal(offering.slots.find((slot) => String(slot._id) === fixture.lectureId).assignedStudentCount, 1);
  });

  it('enforces one schedule per student and term at the database layer', async () => {
    const schedule = await StudentSchedule.findById(fixture.scheduleA).lean();
    await assert.rejects(
      StudentSchedule.create({ student: schedule.student, term: schedule.term, status: 'draft', courses: [] }),
      (error) => error.code === 11000
    );
  });

  it('assigns and reserves capacity exactly once in a review-ready schedule', async () => {
    await StudentSchedule.updateOne({ _id: fixture.scheduleB }, { $set: { status: 'ready_for_student_review' } });
    const first = await assign(fixture.studentB, fixture.scheduleB, [fixture.tutorialId], coordinator);
    assert.equal(first.status, 200, JSON.stringify(first.data));
    assert.equal(first.data.schedule.status, 'ready_for_student_review');
    let offering = await CourseOffering.findById(fixture.offeringId).lean();
    assert.equal(offering.slots.find((slot) => String(slot._id) === fixture.tutorialId).assignedStudentCount, 1);
    const schedule = await StudentSchedule.findById(fixture.scheduleB).lean();
    assert.deepEqual(schedule.courses[0].reservedSlots.map(String), [fixture.tutorialId]);

    const duplicate = await assign(fixture.studentB, fixture.scheduleB, [fixture.tutorialId], coordinator);
    assert.equal(duplicate.status, 409);
    offering = await CourseOffering.findById(fixture.offeringId).lean();
    assert.equal(offering.slots.find((slot) => String(slot._id) === fixture.tutorialId).assignedStudentCount, 1);
  });

  it('rejects assignment in a processed schedule without reserving capacity', async () => {
    await StudentSchedule.updateOne({ _id: fixture.scheduleA }, { $set: { status: 'processed' } });
    const result = await assign(fixture.studentA, fixture.scheduleA, [fixture.lectureId]);
    assert.equal(result.status, 409);
    const offering = await CourseOffering.findById(fixture.offeringId).lean();
    assert.equal(offering.slots.find((slot) => String(slot._id) === fixture.lectureId).assignedStudentCount, 0);
    const schedule = await StudentSchedule.findById(fixture.scheduleA).lean();
    assert.deepEqual(schedule.courses[0].slots, []);
    assert.deepEqual(schedule.courses[0].reservedSlots, []);
  });

  it('rejects a course absent from the schedule, a wrong offering, and an invalid slot', async () => {
    assert.equal((await assign(fixture.studentEmpty, fixture.scheduleEmpty, [fixture.lectureId])).status, 409);
    assert.equal((await options(fixture.studentWrong, fixture.scheduleWrong)).status, 409);
    assert.equal((await assign(fixture.studentA, fixture.scheduleA, [new mongoose.Types.ObjectId().toString()])).status, 400);
  });

  it('rejects a stale assignment after Req72 removes the course', async () => {
    const removed = await call('DELETE', base(fixture.studentA, fixture.scheduleA), { token: advisor });
    assert.equal(removed.status, 200, JSON.stringify(removed.data));
    const result = await assign(fixture.studentA, fixture.scheduleA, [fixture.lectureId]);
    assert.equal(result.status, 409);
    const schedule = await StudentSchedule.findById(fixture.scheduleA).lean();
    assert.deepEqual(schedule.courses, []);
    const offering = await CourseOffering.findById(fixture.offeringId).lean();
    assert.equal(offering.slots.find((slot) => String(slot._id) === fixture.lectureId).assignedStudentCount, 0);
  });

  it('rejects a duplicate reservation marker without incrementing capacity', async () => {
    await StudentSchedule.updateOne(
      { _id: fixture.scheduleA, 'courses.course': fixture.courseId },
      { $addToSet: { 'courses.$.reservedSlots': new mongoose.Types.ObjectId(fixture.lectureId) } }
    );
    const result = await assign(fixture.studentA, fixture.scheduleA, [fixture.lectureId]);
    assert.equal(result.status, 409);
    const offering = await CourseOffering.findById(fixture.offeringId).lean();
    assert.equal(offering.slots.find((slot) => String(slot._id) === fixture.lectureId).assignedStudentCount, 0);
  });

  it('rejects unauthenticated and unauthorized roles', async () => {
    const path = `${base(fixture.studentA, fixture.scheduleA)}/slots`;
    assert.equal((await call('POST', path, { body: { slotIds: [fixture.lectureId] } })).status, 401);
    assert.equal((await assign(fixture.studentA, fixture.scheduleA, [fixture.lectureId], normalStudent)).status, 403);
    assert.equal((await change(fixture.studentA, fixture.scheduleA, fixture.lectureId, fixture.replacementLectureId, normalStudent)).status, 403);
  });

  it('rejects timetable overlaps before changing the schedule or capacity', async () => {
    await StudentSchedule.updateOne(
      { _id: fixture.scheduleA, 'courses.course': fixture.courseId },
      { $addToSet: {
        'courses.$.slots': new mongoose.Types.ObjectId(fixture.overlappingLabId),
        'courses.$.reservedSlots': new mongoose.Types.ObjectId(fixture.overlappingLabId)
      } }
    );
    const result = await assign(fixture.studentA, fixture.scheduleA, [fixture.lectureId]);
    assert.equal(result.status, 409);
    const schedule = await StudentSchedule.findById(fixture.scheduleA).lean();
    assert.deepEqual(schedule.courses[0].slots.map(String), [fixture.overlappingLabId]);
    const offering = await CourseOffering.findById(fixture.offeringId).lean();
    assert.equal(offering.slots.find((slot) => String(slot._id) === fixture.lectureId).assignedStudentCount, 0);
  });

  it('changes a slot atomically and transfers its capacity reservation', async () => {
    assert.equal((await assign(fixture.studentA, fixture.scheduleA, [fixture.lectureId])).status, 200);
    const result = await change(fixture.studentA, fixture.scheduleA, fixture.lectureId, fixture.replacementLectureId, coordinator);
    assert.equal(result.status, 200, JSON.stringify(result.data));
    assert.equal(result.data.changed.from.slotId, fixture.lectureId);
    assert.equal(result.data.changed.to.slotId, fixture.replacementLectureId);
    const schedule = await StudentSchedule.findById(fixture.scheduleA).lean();
    assert.deepEqual(schedule.courses[0].slots.map(String), [fixture.replacementLectureId]);
    assert.deepEqual(schedule.courses[0].reservedSlots.map(String), [fixture.replacementLectureId]);
    const offering = await CourseOffering.findById(fixture.offeringId).lean();
    assert.equal(offering.slots.find((slot) => String(slot._id) === fixture.lectureId).assignedStudentCount, 0);
    assert.equal(offering.slots.find((slot) => String(slot._id) === fixture.replacementLectureId).assignedStudentCount, 1);

    const repeated = await change(fixture.studentA, fixture.scheduleA, fixture.lectureId, fixture.replacementLectureId);
    assert.equal(repeated.status, 409);
    const afterRepeat = await CourseOffering.findById(fixture.offeringId).lean();
    assert.equal(afterRepeat.slots.find((slot) => String(slot._id) === fixture.lectureId).assignedStudentCount, 0);
    assert.equal(afterRepeat.slots.find((slot) => String(slot._id) === fixture.replacementLectureId).assignedStudentCount, 1);
  });

  it('allows Advisors and Coordinators to change slots in Ready for Student Review', async () => {
    await StudentSchedule.updateOne({ _id: fixture.scheduleA }, { $set: { status: 'ready_for_student_review' } });
    assert.equal((await assign(fixture.studentA, fixture.scheduleA, [fixture.lectureId], coordinator)).status, 200);
    const result = await change(fixture.studentA, fixture.scheduleA, fixture.lectureId, fixture.replacementLectureId, advisor);
    assert.equal(result.status, 200, JSON.stringify(result.data));
    assert.equal(result.data.schedule.status, 'ready_for_student_review');
    const schedule = await StudentSchedule.findById(fixture.scheduleA).lean();
    assert.deepEqual(schedule.courses[0].slots.map(String), [fixture.replacementLectureId]);
    assert.deepEqual(schedule.courses[0].reservedSlots.map(String), [fixture.replacementLectureId]);
    const offering = await CourseOffering.findById(fixture.offeringId).lean();
    assert.equal(offering.slots.find((slot) => String(slot._id) === fixture.lectureId).assignedStudentCount, 0);
    assert.equal(offering.slots.find((slot) => String(slot._id) === fixture.replacementLectureId).assignedStudentCount, 1);
  });

  it('rejects slot changes in Processed schedules without releasing or reserving capacity', async () => {
    assert.equal((await assign(fixture.studentA, fixture.scheduleA, [fixture.lectureId])).status, 200);
    await StudentSchedule.updateOne({ _id: fixture.scheduleA }, { $set: { status: 'processed' } });
    const result = await change(fixture.studentA, fixture.scheduleA, fixture.lectureId, fixture.replacementLectureId);
    assert.equal(result.status, 409);
    const schedule = await StudentSchedule.findById(fixture.scheduleA).lean();
    assert.deepEqual(schedule.courses[0].slots.map(String), [fixture.lectureId]);
    assert.deepEqual(schedule.courses[0].reservedSlots.map(String), [fixture.lectureId]);
    const offering = await CourseOffering.findById(fixture.offeringId).lean();
    assert.equal(offering.slots.find((slot) => String(slot._id) === fixture.lectureId).assignedStudentCount, 1);
    assert.equal(offering.slots.find((slot) => String(slot._id) === fixture.replacementLectureId).assignedStudentCount, 0);
  });

  it('serializes concurrent duplicate slot changes without double-adjusting capacity', async () => {
    assert.equal((await assign(fixture.studentA, fixture.scheduleA, [fixture.lectureId])).status, 200);
    const results = await Promise.all([
      change(fixture.studentA, fixture.scheduleA, fixture.lectureId, fixture.replacementLectureId, advisor),
      change(fixture.studentA, fixture.scheduleA, fixture.lectureId, fixture.replacementLectureId, coordinator)
    ]);
    assert.deepEqual(results.map((result) => result.status).sort(), [200, 409]);
    const schedule = await StudentSchedule.findById(fixture.scheduleA).lean();
    assert.deepEqual(schedule.courses[0].slots.map(String), [fixture.replacementLectureId]);
    assert.deepEqual(schedule.courses[0].reservedSlots.map(String), [fixture.replacementLectureId]);
    const offering = await CourseOffering.findById(fixture.offeringId).lean();
    assert.equal(offering.slots.find((slot) => String(slot._id) === fixture.lectureId).assignedStudentCount, 0);
    assert.equal(offering.slots.find((slot) => String(slot._id) === fixture.replacementLectureId).assignedStudentCount, 1);
  });

  it('keeps the old slot when a replacement is full or overlaps another assignment', async () => {
    assert.equal((await assign(fixture.studentA, fixture.scheduleA, [fixture.lectureId])).status, 200);
    await CourseOffering.updateOne(
      { _id: fixture.offeringId, 'slots._id': fixture.replacementLectureId },
      { $set: { 'slots.$.assignedStudentCount': 2 } }
    );
    const full = await change(fixture.studentA, fixture.scheduleA, fixture.lectureId, fixture.replacementLectureId);
    assert.equal(full.status, 409);
    let schedule = await StudentSchedule.findById(fixture.scheduleA).lean();
    assert.deepEqual(schedule.courses[0].slots.map(String), [fixture.lectureId]);
    let offering = await CourseOffering.findById(fixture.offeringId).lean();
    assert.equal(offering.slots.find((slot) => String(slot._id) === fixture.lectureId).assignedStudentCount, 1);
    assert.equal(offering.slots.find((slot) => String(slot._id) === fixture.replacementLectureId).assignedStudentCount, 2);

    await CourseOffering.updateOne(
      { _id: fixture.offeringId, 'slots._id': fixture.replacementLectureId },
      { $set: { 'slots.$.assignedStudentCount': 0 } }
    );
    assert.equal((await assign(fixture.studentA, fixture.scheduleA, [fixture.tutorialId, fixture.nonOverlappingLabId])).status, 200);
    const overlap = await change(fixture.studentA, fixture.scheduleA, fixture.lectureId, fixture.overlappingLectureId);
    assert.equal(overlap.status, 409);
    schedule = await StudentSchedule.findById(fixture.scheduleA).lean();
    assert.deepEqual(schedule.courses[0].slots.map(String).sort(), [fixture.lectureId, fixture.tutorialId, fixture.nonOverlappingLabId].sort());
    offering = await CourseOffering.findById(fixture.offeringId).lean();
    assert.equal(offering.slots.find((slot) => String(slot._id) === fixture.lectureId).assignedStudentCount, 1);
    assert.equal(offering.slots.find((slot) => String(slot._id) === fixture.overlappingLectureId).assignedStudentCount, 0);
  });

  it('rejects full capacity and rolls back earlier reservations in a multi-slot request', async () => {
    await CourseOffering.updateOne(
      { _id: fixture.offeringId, 'slots._id': fixture.tutorialId },
      { $set: { 'slots.$.assignedStudentCount': 2 } }
    );
    const result = await assign(fixture.studentA, fixture.scheduleA, [fixture.lectureId, fixture.tutorialId]);
    assert.equal(result.status, 409);
    const schedule = await StudentSchedule.findById(fixture.scheduleA).lean();
    assert.deepEqual(schedule.courses[0].slots, []);
    assert.deepEqual(schedule.courses[0].reservedSlots, []);
    const offering = await CourseOffering.findById(fixture.offeringId).lean();
    assert.equal(offering.slots.find((slot) => String(slot._id) === fixture.lectureId).assignedStudentCount, 0);
    assert.equal(offering.slots.find((slot) => String(slot._id) === fixture.tutorialId).assignedStudentCount, 2);
  });

  it('allows only one of two students to reserve the final seat', async () => {
    const results = await Promise.all([
      assign(fixture.studentA, fixture.scheduleA, [fixture.lectureId], advisor),
      assign(fixture.studentB, fixture.scheduleB, [fixture.lectureId], coordinator)
    ]);
    assert.deepEqual(results.map((result) => result.status).sort(), [200, 409]);
    const offering = await CourseOffering.findById(fixture.offeringId).lean();
    assert.equal(offering.slots.find((slot) => String(slot._id) === fixture.lectureId).assignedStudentCount, 1);
    const schedules = await StudentSchedule.find({ _id: { $in: [fixture.scheduleA, fixture.scheduleB] } }).lean();
    assert.equal(schedules.filter((schedule) => schedule.courses[0].slots.some((id) => String(id) === fixture.lectureId)).length, 1);
  });
});
