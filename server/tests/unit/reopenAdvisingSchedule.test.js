import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { afterEach, describe, it, mock } from 'node:test';
import StudentSchedule from '../../src/models/StudentSchedule.js';
import { reopenAdvisingSchedule } from '../../src/controllers/scheduleActivityController.js';

const id = () => String(new mongoose.Types.ObjectId());
const staffId = id();

// Replaces the database calls. Returns what the controller tried to write.
function mockDatabase({ status = 'processed', advisor = staffId, written = true } = {}) {
  const student = { _id: id(), fullName: 'Test Student', role: 'advising_student', student: { studentId: '61-1001', assignedAdvisor: advisor } };
  const schedule = { _id: id(), student, status, scheduleVersion: 2 };
  const calls = { update: null };
  mock.method(StudentSchedule, 'findById', () => ({ populate: async () => schedule }));
  mock.method(StudentSchedule, 'findOneAndUpdate', async (filter, change) => {
    calls.update = { filter, change };
    return written ? { _id: schedule._id, status: 'draft', scheduleVersion: 2 } : null;
  });
  return { schedule, calls };
}

const response = () => ({ statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } });
async function callReopen(body, role = 'coordinator') {
  const res = response();
  await reopenAdvisingSchedule({ params: { scheduleId: id() }, body, user: { _id: staffId, role } }, res, (error) => { throw error; });
  return res;
}

describe('Req 82 reopen a processed advising schedule', () => {
  afterEach(() => mock.restoreAll());

  it('reopens a processed schedule back to Draft and keeps the reason', async () => {
    const { schedule, calls } = mockDatabase();
    const res = await callReopen({ reason: '  Lab clash with CSEN 401  ' });
    assert.equal(res.statusCode, 200);
    assert.match(res.body.message, /back to Draft/);
    assert.deepEqual(calls.update.filter, { _id: schedule._id, status: 'processed' });
    assert.equal(calls.update.change.$set.status, 'draft');
    assert.equal(calls.update.change.$set.reopeningReason, 'Lab clash with CSEN 401');
    assert.deepEqual(calls.update.change.$unset, { processedAt: 1 });
  });

  it('requires a reason', async () => {
    const { calls } = mockDatabase();
    for (const body of [{}, { reason: '' }, { reason: '    ' }, { reason: 42 }]) {
      const res = await callReopen(body);
      assert.equal(res.statusCode, 400);
      assert.equal(res.body.message, 'A reason is required to reopen a schedule.');
    }
    assert.equal(calls.update, null);
  });

  it('refuses a reason longer than 1,000 characters', async () => {
    mockDatabase();
    assert.equal((await callReopen({ reason: 'a'.repeat(1001) })).statusCode, 400);
  });

  it('only reopens a processed schedule', async () => {
    for (const status of ['draft', 'ready_for_student_review']) {
      const { calls } = mockDatabase({ status });
      const res = await callReopen({ reason: 'Needs a change' });
      assert.equal(res.statusCode, 409);
      assert.equal(calls.update, null);
      mock.restoreAll();
    }
  });

  it('lets only the first of two reopenings at the same time succeed', async () => {
    mockDatabase({ written: false });
    const res = await callReopen({ reason: 'Needs a change' });
    assert.equal(res.statusCode, 409);
    assert.match(res.body.message, /already reopened/);
  });

  it('lets only the assigned Advisor or a Coordinator reopen', async () => {
    mockDatabase({ advisor: id() });
    assert.equal((await callReopen({ reason: 'Needs a change' }, 'advisor')).statusCode, 403);
    mock.restoreAll();
    mockDatabase();
    assert.equal((await callReopen({ reason: 'Needs a change' }, 'advising_student')).statusCode, 403);
  });
});
