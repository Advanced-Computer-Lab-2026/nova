// Req 78 integration tests. Requires a running seeded API and MongoDB replica set:
//   npm run dev
//   node --env-file=.env --test tests/scheduleSlotRequirements.test.js
import { after, afterEach, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { applyMongoDnsServers } from '../src/config/db.js';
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

describe('Requirement 78: remove an assigned slot', () => {
  let advisor;
  let coordinator;
  let normalStudent;
  let fixture;
  let chosen;

  before(async () => {
    advisor = await login('advisor2.nova@guc.edu.eg');
    coordinator = await login('coordinator.nova@guc.edu.eg');
    normalStudent = await login('student02.nova@student.guc.edu.eg');

    if (!process.env.MONGO_URI) throw new Error('MONGO_URI is required to run Req 78 integration tests.');
    applyMongoDnsServers();
    await mongoose.connect(process.env.MONGO_URI, { dbName: process.env.DB_NAME || 'nova' });

    const candidates = await User.find({ role: 'advising_student', isActive: true }).select('student.studentId').lean();
    for (const candidate of candidates) {
      if (!candidate.student?.studentId) continue;
      const result = await call('GET', `/schedules/students/${encodeURIComponent(candidate.student.studentId)}`, { token: advisor });
      if (result.status !== 200 || !['draft', 'ready_for_student_review'].includes(result.data.schedule?.status)) continue;
      const courses = result.data.schedule.courses ?? [];
      const lecture = courses.flatMap((course) => course.slots.map((slot) => ({ course, slot }))).find((item) => item.slot.type === 'lecture');
      const component = courses.flatMap((course) => course.slots.map((slot) => ({ course, slot }))).find((item) => ['tutorial', 'lab'].includes(item.slot.type));
      if (lecture && component) {
        fixture = { studentId: candidate.student.studentId, schedule: result.data.schedule };
        fixture.mongoSchedule = await StudentSchedule.findById(fixture.schedule.id).lean();
        fixture.lecture = lecture;
        fixture.component = component;
        break;
      }
    }
    assert.ok(fixture, 'Seed data must include a draft or review-ready advising schedule with lecture and tutorial/lab slots.');
  });

  afterEach(async () => {
    if (!fixture || !chosen) return;
    const { schedule, course, slot, originalCount, originalStatus } = chosen;
    await StudentSchedule.updateOne(
      { _id: schedule.id, 'courses.course': course.courseId },
      {
        $addToSet: { 'courses.$.slots': new mongoose.Types.ObjectId(slot.slotId) },
        $set: {
          status: originalStatus,
          'courses.$.reservedSlots': chosen.originalReservedSlotIds.map((id) => new mongoose.Types.ObjectId(id))
        }
      }
    );
    const offeringId = fixture.mongoSchedule.courses.find((item) => String(item.course) === course.courseId).offering;
    await CourseOffering.updateOne(
      { _id: offeringId, 'slots._id': slot.slotId },
      { $set: { 'slots.$.assignedStudentCount': originalCount } }
    );
    chosen = null;
  });

  after(async () => {
    if (mongoose.connection.readyState) await mongoose.disconnect();
  });

  async function track(item = fixture.lecture, { otherOccupiedSeats = false } = {}) {
    if (chosen) return;
    const originalCount = await countFor(item);
    const offeringId = fixture.mongoSchedule.courses.find((course) => String(course.course) === item.course.courseId).offering;
    const courseEntry = fixture.mongoSchedule.courses.find((course) => String(course.course) === item.course.courseId);
    const originalReservedSlotIds = (courseEntry.reservedSlots ?? []).map(String);
    const alreadyReserved = originalReservedSlotIds.includes(String(item.slot.slotId));
    chosen = {
      schedule: fixture.schedule,
      course: item.course,
      slot: item.slot,
      originalCount,
      originalStatus: fixture.mongoSchedule.status,
      originalReservedSlotIds,
      startingCount: originalCount,
      expectedCount: originalCount
    };
    await StudentSchedule.updateOne(
      { _id: fixture.schedule.id, 'courses.course': item.course.courseId },
      { $addToSet: { 'courses.$.reservedSlots': new mongoose.Types.ObjectId(item.slot.slotId) } }
    );
    chosen.startingCount = originalCount + (alreadyReserved ? 0 : 1) + (otherOccupiedSeats ? 1 : 0);
    chosen.expectedCount = chosen.startingCount - 1;
    await CourseOffering.updateOne(
      { _id: offeringId, 'slots._id': item.slot.slotId },
      { $set: { 'slots.$.assignedStudentCount': chosen.startingCount } }
    );
  }

  async function remove(token, item = fixture.lecture) {
    await track(item, { otherOccupiedSeats: true });
    const path = `/schedules/students/${encodeURIComponent(fixture.studentId)}/${fixture.schedule.id}/courses/${item.course.courseId}/slots/${item.slot.slotId}`;
    return call('DELETE', path, { token });
  }

  async function countFor(item) {
    const offeringId = fixture.mongoSchedule.courses.find((course) => String(course.course) === item.course.courseId).offering;
    const offering = await CourseOffering.findById(offeringId).lean();
    return offering.slots.find((slot) => String(slot._id) === item.slot.slotId).assignedStudentCount;
  }

  it('allows an Advisor to remove one lecture from a draft and releases its reservation', async () => {
    const result = await remove(advisor, fixture.lecture);
    assert.equal(result.status, 200, JSON.stringify(result.data));
    assert.equal(await countFor(fixture.lecture), chosen.expectedCount);
    const schedule = await StudentSchedule.findById(fixture.schedule.id).lean();
    const course = schedule.courses.find((entry) => String(entry.course) === fixture.lecture.course.courseId);
    assert.ok(!course.slots.some((id) => String(id) === fixture.lecture.slot.slotId));
    assert.ok(schedule.courses.some((entry) => String(entry.course) === fixture.lecture.course.courseId));
  });

  it('allows a Coordinator to remove a tutorial or lab reservation without changing other slots', async () => {
    const otherSlots = fixture.component.course.slots.filter((slot) => slot.slotId !== fixture.component.slot.slotId).map((slot) => slot.slotId);
    const result = await remove(coordinator, fixture.component);
    assert.equal(result.status, 200, JSON.stringify(result.data));
    assert.equal(await countFor(fixture.component), chosen.expectedCount);
    const schedule = await StudentSchedule.findById(fixture.schedule.id).lean();
    const course = schedule.courses.find((entry) => String(entry.course) === fixture.component.course.courseId);
    assert.ok(course, 'The course must remain in the schedule.');
    assert.ok(otherSlots.every((id) => course.slots.some((current) => String(current) === id)));
  });

  it('allows removal from a review-ready schedule and releases the reservation once', async () => {
    await track(fixture.lecture, { otherOccupiedSeats: true });
    await StudentSchedule.updateOne({ _id: fixture.schedule.id }, { $set: { status: 'ready_for_student_review' } });
    const result = await remove(coordinator, fixture.lecture);
    assert.equal(result.status, 200, JSON.stringify(result.data));
    assert.equal(result.data.schedule.status, 'ready_for_student_review');
    assert.equal(await countFor(fixture.lecture), chosen.expectedCount);

    const optionsPath = `/schedules/students/${encodeURIComponent(fixture.studentId)}/${fixture.schedule.id}/courses/${fixture.lecture.course.courseId}/slot-options`;
    const options = await call('GET', optionsPath, { token: advisor });
    assert.equal(options.status, 200, JSON.stringify(options.data));
    const releasedSlot = options.data.slots.find((slot) => slot.slotId === fixture.lecture.slot.slotId);
    assert.equal(releasedSlot.isAssigned, false);
    assert.equal(releasedSlot.remainingCapacity, releasedSlot.maximumCapacity - releasedSlot.assignedStudentCount);
  });

  it('rolls back slot removal when its recorded reservation cannot be released', async () => {
    await track(fixture.lecture, { otherOccupiedSeats: true });
    await CourseOffering.updateOne(
      { _id: fixture.mongoSchedule.courses.find((entry) => String(entry.course) === fixture.lecture.course.courseId).offering, 'slots._id': fixture.lecture.slot.slotId },
      { $set: { 'slots.$.assignedStudentCount': 0 } }
    );

    const result = await remove(advisor, fixture.lecture);
    assert.equal(result.status, 409);
    const schedule = await StudentSchedule.findById(fixture.schedule.id).lean();
    const course = schedule.courses.find((entry) => String(entry.course) === fixture.lecture.course.courseId);
    assert.ok(course.slots.some((id) => String(id) === fixture.lecture.slot.slotId));
    assert.ok(course.reservedSlots.some((id) => String(id) === fixture.lecture.slot.slotId));
    assert.equal(await countFor(fixture.lecture), 0);
  });

  it('rejects unauthorized, missing and already removed requests without changing capacity', async () => {
    await track(fixture.lecture, { otherOccupiedSeats: true });
    const path = `/schedules/students/${encodeURIComponent(fixture.studentId)}/${fixture.schedule.id}/courses/${fixture.lecture.course.courseId}/slots/${fixture.lecture.slot.slotId}`;
    const originalCount = chosen.startingCount;
    assert.equal((await call('DELETE', path)).status, 401);
    assert.equal((await call('DELETE', path, { token: normalStudent })).status, 403);
    assert.equal((await call('DELETE', `${path.slice(0, path.lastIndexOf('/') + 1)}000000000000000000000000`, { token: coordinator })).status, 409);
    assert.equal(await countFor(fixture.lecture), originalCount);
  });

  it('does not remove the same slot twice when the request is repeated', async () => {
    await track(fixture.lecture, { otherOccupiedSeats: true });
    const originalCount = chosen.startingCount;
    assert.equal((await remove(coordinator, fixture.lecture)).status, 200);
    assert.equal((await remove(coordinator, fixture.lecture)).status, 409);
    assert.equal(await countFor(fixture.lecture), originalCount - 1);
  });

  it('serializes simultaneous removals of the same assignment', async () => {
    await track(fixture.lecture, { otherOccupiedSeats: true });
    const originalCount = chosen.startingCount;
    const path = `/schedules/students/${encodeURIComponent(fixture.studentId)}/${fixture.schedule.id}/courses/${fixture.lecture.course.courseId}/slots/${fixture.lecture.slot.slotId}`;
    const results = await Promise.all([
      call('DELETE', path, { token: advisor }),
      call('DELETE', path, { token: coordinator })
    ]);
    assert.deepEqual(results.map((result) => result.status).sort(), [200, 409]);
    assert.equal(await countFor(fixture.lecture), originalCount - 1);
  });

  it('rejects removal from a processed seat-reserving schedule without changing capacity', async () => {
    await track(fixture.lecture, { otherOccupiedSeats: true });
    await StudentSchedule.updateOne({ _id: fixture.schedule.id }, { $set: { status: 'processed' } });
    const result = await remove(coordinator, fixture.lecture);
    assert.equal(result.status, 409);
    assert.equal(await countFor(fixture.lecture), chosen.startingCount);
  });
});
