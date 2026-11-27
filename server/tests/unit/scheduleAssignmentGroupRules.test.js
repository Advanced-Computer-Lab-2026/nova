import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import mongoose from 'mongoose';
import CourseOffering from '../../src/models/CourseOffering.js';
import { assertOneGroupPerType } from '../../src/services/scheduleSlotAssignmentService.js';

describe('one group per course component assignment', () => {
  const id = () => new mongoose.Types.ObjectId();
  function offering() {
    const offering = new CourseOffering({ slots: [
      { _id: id(), type: 'tutorial', groupNumber: 'T1' },
      { _id: id(), type: 'tutorial', groupNumber: 'T1' },
      { _id: id(), type: 'tutorial', groupNumber: 'T2' },
      { _id: id(), type: 'lab', groupNumber: 'B1' },
      { _id: id(), type: 'lab', groupNumber: 'B2' }
    ] });
    return offering;
  }

  it('allows multiple weekly sessions from one tutorial group and a separate lab group', () => {
    const doc = offering();
    const [t1a, t1b, , b1] = doc.slots;
    assert.doesNotThrow(() => assertOneGroupPerType([], [t1a, t1b, b1], doc));
  });

  it('rejects a second tutorial or lab group for the same course schedule', () => {
    const doc = offering();
    const [t1a, , t2, , b2] = doc.slots;
    assert.throws(() => assertOneGroupPerType([String(t1a._id)], [t2], doc), /only one tutorial group/);
    assert.throws(() => assertOneGroupPerType([], [doc.slots[3], b2], doc), /only one lab group/);
  });

  it('does not impose a cross-course restriction because checks are scoped to one offering', () => {
    const first = offering();
    const second = offering();
    assert.doesNotThrow(() => assertOneGroupPerType([], [first.slots[0]], first));
    assert.doesNotThrow(() => assertOneGroupPerType([], [second.slots[2]], second));
  });
});
