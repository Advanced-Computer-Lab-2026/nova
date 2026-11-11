// Req 72 integration tests. Requires a running seeded API and MongoDB replica set:
//   npm run dev
//   node --env-file=.env --test tests/scheduleCourseRequirements.test.js
import { after, afterEach, before, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { applyMongoDnsServers } from '../src/config/db.js';
import AcademicRecord from '../src/models/AcademicRecord.js';
import CourseOffering from '../src/models/CourseOffering.js';
import StudentSchedule from '../src/models/StudentSchedule.js';
import User from '../src/models/User.js';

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

const login = async (email) => {
  const result = await call('POST', '/auth/login', { body: { email, password: PASSWORD } });
  assert.equal(result.status, 200, `Could not log in ${email}; make sure the seed is loaded.`);
  return result.data.token;
};

describe('Requirement 72: remove a non-mandatory course from an advising draft', () => {
  let advisor;
  let coordinator;
  let normalStudent;
  let administrator;
  let fixture;
  let temporaryRecordId;
  let academicRecordSnapshots = [];

  before(async () => {
    advisor = await login('advisor2.nova@guc.edu.eg');
    coordinator = await login('coordinator.nova@guc.edu.eg');
    normalStudent = await login('student02.nova@student.guc.edu.eg');
    administrator = await login('admin.nova@guc.edu.eg');

    if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required to run Req 72 integration tests.');
    applyMongoDnsServers();
    await mongoose.connect(process.env.MONGO_URI, { dbName: process.env.DB_NAME || 'nova' });

    const students = await User.find({ role: 'advising_student', isActive: true })
      .select('student.studentId')
      .lean();
    for (const candidate of students) {
      const studentId = candidate.student?.studentId;
      if (!studentId) continue;

      const scheduleResult = await call('GET', `/schedules/students/${encodeURIComponent(studentId)}`, { token: advisor });
      const schedule = scheduleResult.data.schedule;
      if (scheduleResult.status !== 200 || schedule?.status !== 'draft') continue;

      const historyResult = await call('GET', `/academic-history/students/${encodeURIComponent(studentId)}`, { token: advisor });
      if (historyResult.status !== 200) continue;
      const mandatoryIds = new Set((historyResult.data.remaining || [])
        .filter((course) => ['failed', 'unattended'].includes(course.status))
        .map((course) => String(course.courseId)));
      const course = schedule.courses.find((item) =>
        !mandatoryIds.has(String(item.courseId)) && item.slots?.length > 0
      );
      if (!course) continue;

      const mongoSchedule = await StudentSchedule.findById(schedule.id).lean();
      const scheduledCourse = mongoSchedule?.courses.find((entry) => String(entry.course) === String(course.courseId));
      if (!scheduledCourse) continue;
      const offering = await CourseOffering.findById(scheduledCourse.offering).lean();
      if (!offering || course.slots.some((viewSlot) => !offering.slots.some((slot) => String(slot._id) === String(viewSlot.slotId)))) continue;

      fixture = {
        studentId,
        schedule,
        mongoSchedule,
        course,
        slotIds: scheduledCourse.slots.map(String),
        offeringId: String(scheduledCourse.offering),
        capacitySnapshots: course.slots.map((viewSlot) => {
          const slot = offering.slots.find((entry) => String(entry._id) === String(viewSlot.slotId));
          return { offeringId: String(offering._id), slotId: String(slot._id), assignedStudentCount: slot.assignedStudentCount };
        })
      };
      break;
    }

    assert.ok(fixture, 'Seed data must include an advising draft with a scheduled non-mandatory course.');
  });

  beforeEach(async () => {
    // Model one other processed seat plus this draft's Req 76 reservation.
    await StudentSchedule.updateOne(
      { _id: fixture.schedule.id, 'courses.course': fixture.course.courseId },
      { $set: { 'courses.$.reservedSlots': fixture.slotIds.map((id) => new mongoose.Types.ObjectId(id)) } }
    );
    for (const original of fixture.capacitySnapshots) {
      await CourseOffering.updateOne(
        { _id: original.offeringId, slots: { $elemMatch: { _id: original.slotId } } },
        { $set: { 'slots.$.assignedStudentCount': original.assignedStudentCount + 2 } }
      );
    }
  });

  afterEach(async () => {
    if (temporaryRecordId) {
      await AcademicRecord.deleteOne({ _id: temporaryRecordId });
      temporaryRecordId = null;
    }
    for (const record of academicRecordSnapshots) {
      await AcademicRecord.updateOne({ _id: record._id }, { $set: { courses: record.courses } });
    }
    academicRecordSnapshots = [];
    if (!fixture) return;

    await StudentSchedule.updateOne(
      { _id: fixture.schedule.id },
      { $set: { courses: fixture.mongoSchedule.courses, status: fixture.mongoSchedule.status } }
    );
    for (const original of fixture.capacitySnapshots) {
      await CourseOffering.updateOne(
        { _id: original.offeringId, slots: { $elemMatch: { _id: original.slotId } } },
        { $set: { 'slots.$.assignedStudentCount': original.assignedStudentCount } }
      );
    }
  });

  after(async () => {
    if (mongoose.connection.readyState) await mongoose.disconnect();
  });

  const path = () => `/schedules/students/${encodeURIComponent(fixture.studentId)}/${fixture.schedule.id}/courses/${fixture.course.courseId}`;
  const remove = (token, target = path()) => call('DELETE', target, { token });

  it('allows an Advisor to remove a non-mandatory draft course and releases only its reserved seats', async () => {
    const result = await remove(advisor);
    assert.equal(result.status, 200, JSON.stringify(result.data));
    assert.ok(!result.data.schedule.courses.some((course) => String(course.courseId) === String(fixture.course.courseId)));

    const remainingIds = result.data.schedule.courses.map((course) => String(course.courseId));
    const expectedIds = fixture.mongoSchedule.courses
      .map((course) => String(course.course))
      .filter((courseId) => courseId !== String(fixture.course.courseId));
    assert.deepEqual(remainingIds.sort(), expectedIds.sort(), 'Unrelated courses must remain assigned.');

    for (const original of fixture.capacitySnapshots) {
      const offering = await CourseOffering.findById(original.offeringId).lean();
      const slot = offering.slots.find((entry) => String(entry._id) === original.slotId);
      assert.equal(slot.assignedStudentCount, original.assignedStudentCount + 1, 'the other processed student’s seat must remain reserved');
    }
  });

  it('allows a Coordinator to remove a course and rejects a repeated removal', async () => {
    const result = await remove(coordinator);
    assert.equal(result.status, 200, JSON.stringify(result.data));

    const alreadyRemoved = await remove(advisor);
    assert.equal(alreadyRemoved.status, 409);
  });

  it('does not change capacity when removing a course with no assigned slots or reservations', async () => {
    await StudentSchedule.updateOne(
      { _id: fixture.schedule.id, 'courses.course': fixture.course.courseId },
      { $set: { 'courses.$.slots': [], 'courses.$.reservedSlots': [] } }
    );
    const countsBeforeRemoval = await Promise.all(fixture.capacitySnapshots.map(async (snapshot) => {
      const offering = await CourseOffering.findById(snapshot.offeringId).lean();
      return offering.slots.find((slot) => String(slot._id) === snapshot.slotId).assignedStudentCount;
    }));

    const result = await remove(advisor);
    assert.equal(result.status, 200, JSON.stringify(result.data));
    const countsAfterRemoval = await Promise.all(fixture.capacitySnapshots.map(async (snapshot) => {
      const offering = await CourseOffering.findById(snapshot.offeringId).lean();
      return offering.slots.find((slot) => String(slot._id) === snapshot.slotId).assignedStudentCount;
    }));
    assert.deepEqual(countsAfterRemoval, countsBeforeRemoval);
  });

  it('rolls back course removal when a recorded reservation cannot be released', async () => {
    const first = fixture.capacitySnapshots[0];
    await CourseOffering.updateOne(
      { _id: first.offeringId, 'slots._id': first.slotId },
      { $set: { 'slots.$.assignedStudentCount': 0 } }
    );

    const result = await remove(advisor);
    assert.equal(result.status, 409);
    const schedule = await StudentSchedule.findById(fixture.schedule.id).lean();
    const course = schedule.courses.find((entry) => String(entry.course) === String(fixture.course.courseId));
    assert.ok(course, 'The course must remain when capacity release fails.');
    assert.deepEqual(course.reservedSlots.map(String), fixture.slotIds);
    const offering = await CourseOffering.findById(first.offeringId).lean();
    assert.equal(offering.slots.find((slot) => String(slot._id) === first.slotId).assignedStudentCount, 0);
  });

  it('rejects a failed or unattended course as mandatory', async () => {
    const originalRecords = await AcademicRecord.find({
      student: fixture.mongoSchedule.student,
      'courses.course': fixture.course.courseId
    }).lean();
    academicRecordSnapshots = originalRecords.map((record) => ({ _id: record._id, courses: record.courses }));
    await AcademicRecord.updateMany(
      { student: fixture.mongoSchedule.student },
      { $pull: { courses: { course: fixture.course.courseId } } }
    );

    let yearStart = 2099;
    while (await AcademicRecord.exists({ student: fixture.mongoSchedule.student, academicYear: `${yearStart}/${yearStart + 1}` })) {
      yearStart += 1;
    }
    const record = await AcademicRecord.create({
      student: fixture.mongoSchedule.student,
      academicYear: `${yearStart}/${yearStart + 1}`,
      courses: [{ course: fixture.course.courseId, status: 'failed', season: 'winter' }]
    });
    temporaryRecordId = record._id;

    const result = await remove(advisor);
    assert.equal(result.status, 409);
    assert.match(result.data.message, /mandatory/i);
    const schedule = await StudentSchedule.findById(fixture.schedule.id).lean();
    assert.ok(schedule.courses.some((course) => String(course.course) === String(fixture.course.courseId)));
  });

  it('rejects non-draft schedules, missing courses, malformed IDs and missing authorization', async () => {
    const pathFor = (scheduleId, courseId) => `/schedules/students/${encodeURIComponent(fixture.studentId)}/${scheduleId}/courses/${courseId}`;
    await StudentSchedule.updateOne({ _id: fixture.schedule.id }, { $set: { status: 'ready_for_student_review' } });
    assert.equal((await remove(advisor)).status, 409);
    await StudentSchedule.updateOne({ _id: fixture.schedule.id }, { $set: { status: 'draft' } });

    assert.equal((await remove(advisor, pathFor(fixture.schedule.id, new mongoose.Types.ObjectId()))).status, 409);
    assert.equal((await remove(advisor, pathFor('invalid', fixture.course.courseId))).status, 400);
    assert.equal((await call('DELETE', path())).status, 401);
    assert.equal((await remove(normalStudent)).status, 403);
    assert.equal((await remove(administrator)).status, 403);
  });

  it('prevents concurrent requests from removing the course more than once or changing capacity', async () => {
    const results = await Promise.all([remove(advisor), remove(coordinator)]);
    assert.deepEqual(results.map((result) => result.status).sort(), [200, 409]);

    for (const original of fixture.capacitySnapshots) {
      const offering = await CourseOffering.findById(original.offeringId).lean();
      const slot = offering.slots.find((entry) => String(entry._id) === original.slotId);
      assert.equal(slot.assignedStudentCount, original.assignedStudentCount + 1, 'the other processed student’s seat must remain reserved');
    }
  });
});
