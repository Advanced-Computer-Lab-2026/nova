import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { describe, it } from 'node:test';
import {
  exchangeScheduleCourses,
  reservationsAreConsistent,
  sameSet,
  snapshotSchedule,
  sortedUnique,
  swapDeadlinePassed
} from '../../src/services/wholeScheduleSwapService.js';
import { studentEventCopy } from '../../src/services/notificationService.js';
import app from '../../src/app.js';

const id = () => new mongoose.Types.ObjectId();

describe('Whole-schedule swap requests (reqs 35-39)', () => {
  it('compares course sets regardless of order and duplicates', () => {
    assert.equal(sameSet(sortedUnique(['B', 'A', 'A']), sortedUnique(['A', 'B'])), true);
    assert.equal(sameSet(sortedUnique(['A', 'B']), sortedUnique(['A', 'C'])), false);
    assert.equal(sameSet(['A'], ['A', 'B']), false);
  });

  it('treats the swap as open until the term deadline passes', () => {
    const now = new Date('2026-10-10T12:00:00Z');
    assert.equal(swapDeadlinePassed({ wholeScheduleSwapDeadline: new Date('2026-10-11T00:00:00Z') }, now), false);
    assert.equal(swapDeadlinePassed({ wholeScheduleSwapDeadline: new Date('2026-10-09T00:00:00Z') }, now), true);
    assert.equal(swapDeadlinePassed({}, now), false);
  });

  it('exchanges slots and reservation markers per course offering without changing any set of seats', () => {
    const offA = id();
    const offB = id();
    const [a1, a2, b1, b2, b3] = [id(), id(), id(), id(), id()];
    const requester = [
      { course: id(), offering: offA, slots: [a1], reservedSlots: [a1] },
      { course: id(), offering: offB, slots: [b1, b2], reservedSlots: [b1, b2] }
    ];
    const completer = [
      // Different order on purpose: matching is by offering, not by position.
      { course: id(), offering: offB, slots: [b3], reservedSlots: [b3] },
      { course: id(), offering: offA, slots: [a2], reservedSlots: [a2] }
    ];
    const result = exchangeScheduleCourses(requester, completer);
    assert.deepEqual(result.requester.map((e) => e.slots.map(String)), [[String(a2)], [String(b3)]]);
    assert.deepEqual(result.requester.map((e) => e.reservedSlots.map(String)), [[String(a2)], [String(b3)]]);
    assert.deepEqual(result.completer.map((e) => e.slots.map(String)), [[String(b1), String(b2)], [String(a1)]]);
    // Offering and course stay with their owner's entry.
    assert.equal(String(result.requester[0].offering), String(offA));
    assert.equal(String(result.completer[0].offering), String(offB));
    // Together the two students still hold exactly the same seats as before.
    const seats = (schedules) => schedules.flatMap((s) => s.flatMap((e) => e.slots.map(String))).sort();
    assert.deepEqual(seats([result.requester, result.completer]), seats([requester, completer]));
  });

  it('refuses to exchange schedules with different offerings', () => {
    const entry = (offering) => ({ course: id(), offering, slots: [], reservedSlots: [] });
    assert.equal(exchangeScheduleCourses([entry(id())], [entry(id())]), null);
    assert.equal(exchangeScheduleCourses([entry(id())], []), null);
    const same = id();
    assert.equal(exchangeScheduleCourses([entry(same), entry(same)], [entry(same), entry(same)]), null);
  });

  it('detects missing or duplicate capacity reservations', () => {
    const [x, y] = [id(), id()];
    assert.equal(reservationsAreConsistent([{ slots: [x, y], reservedSlots: [y, x] }]), true);
    assert.equal(reservationsAreConsistent([{ slots: [x, y], reservedSlots: [x] }]), false);
    assert.equal(reservationsAreConsistent([{ slots: [x, x], reservedSlots: [x, x] }]), false);
    assert.equal(reservationsAreConsistent([{ slots: [x], reservedSlots: undefined }]), false);
  });

  it('snapshots a schedule without seat counts, lecture before tutorial before lab', () => {
    const lab = { _id: id(), type: 'lab', groupNumber: 'L1', day: 'Sunday', startTime: '10:00', endTime: '11:30', room: 'C1', maximumCapacity: 20, assignedStudentCount: 5 };
    const lecture = { _id: id(), type: 'lecture', groupNumber: 'G1', day: 'Monday', startTime: '08:30', endTime: '10:00', room: 'H1', maximumCapacity: 200, assignedStudentCount: 100 };
    const slots = [lab, lecture];
    slots.id = (slotId) => slots.find((slot) => String(slot._id) === String(slotId));
    const schedule = { courses: [{ course: { code: 'CSEN 701', name: 'Embedded' }, offering: { slots }, slots: [lab._id, lecture._id] }] };
    const [course] = snapshotSchedule(schedule);
    assert.equal(course.courseCode, 'CSEN 701');
    assert.deepEqual(course.slots.map((slot) => slot.type), ['lecture', 'lab']);
    assert.equal('remainingCapacity' in course.slots[0], false);
  });

  it('has notification copy for the swap events the requests send', () => {
    assert.ok(studentEventCopy.normal_student.group_swap_open);
    assert.ok(studentEventCopy.normal_student.group_swap_completed);
  });

  it('registers the swap routes behind authentication and the normal-student check', async () => {
    const server = app.listen(0);
    try {
      const { port } = server.address();
      const call = (method, path) => fetch(`http://127.0.0.1:${port}/api/student/schedule/swap-requests${path}`, { method });
      for (const [method, path] of [['POST', ''], ['GET', ''], ['GET', '/open'], ['POST', '/abc/complete'], ['PATCH', '/abc/withdraw']]) {
        const response = await call(method, path);
        assert.equal(response.status, 401, `${method} ${path || '/'} should require a login`);
      }
    } finally {
      server.close();
    }
  });
});
