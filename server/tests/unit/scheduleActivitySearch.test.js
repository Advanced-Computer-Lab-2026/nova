import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import ScheduleActivity from '../../src/models/ScheduleActivity.js';
import User from '../../src/models/User.js';
import { listScheduleActivity } from '../../src/controllers/scheduleActivityController.js';

// Calls the controller with the given query and returns the response plus the
// MongoDB filter it built, without touching a real database.
async function callList(query) {
  let usedFilter;
  mock.method(User, 'find', () => ({ distinct: async () => ['student-1'] }));
  mock.method(ScheduleActivity, 'find', (filter) => {
    usedFilter = filter;
    const chain = { sort: () => chain, skip: () => chain, limit: () => chain, lean: async () => [] };
    return chain;
  });
  mock.method(ScheduleActivity, 'countDocuments', async () => 0);
  const res = { statusCode: 200, body: undefined, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
  await listScheduleActivity({ user: { role: 'coordinator' }, query }, res, (error) => { throw error; });
  return { res, filter: usedFilter };
}

const entries = [
  { studentId: '64-12345', staffFullName: 'Hany Mostafa', staffEmail: 'coordinator.nova@guc.edu.eg' },
  { studentId: '61-2001', staffFullName: 'Mona Adel', staffEmail: 'mona.adel@guc.edu.eg' }
];

// Applies the search part of the filter to sample entries, the way MongoDB would.
function matching(filter) {
  const conditions = filter.$and[0].$or;
  return entries.filter((entry) => conditions.some((condition) => {
    const [field, pattern] = Object.entries(condition)[0];
    return pattern.test(entry[field]);
  })).map((entry) => entry.studentId);
}

describe('Req 125 schedule activity history search', () => {
  afterEach(() => mock.restoreAll());

  it('does not search when the search box is empty', async () => {
    assert.equal((await callList({ search: '   ' })).filter.$and, undefined);
  });

  it('finds entries by student ID', async () => {
    assert.deepEqual(matching((await callList({ search: '64-12345' })).filter), ['64-12345']);
  });

  it("finds entries by part of the staff member's name, ignoring capital letters", async () => {
    assert.deepEqual(matching((await callList({ search: 'mona' })).filter), ['61-2001']);
    assert.deepEqual(matching((await callList({ search: 'HANY MOS' })).filter), ['64-12345']);
  });

  it("finds entries by the staff member's GUC email", async () => {
    assert.deepEqual(matching((await callList({ search: 'coordinator.nova@guc.edu.eg' })).filter), ['64-12345']);
  });

  it('treats special characters as plain text', async () => {
    assert.deepEqual(matching((await callList({ search: '.*' })).filter), []);
  });

  it('works together with the req 124 filters', async () => {
    const { filter } = await callList({ search: 'mona', action: 'reopened' });
    assert.equal(filter.action, 'reopened');
    assert.deepEqual(matching(filter), ['61-2001']);
  });

  it('rejects search text that is too long', async () => {
    const { res } = await callList({ search: 'a'.repeat(101) });
    assert.equal(res.statusCode, 400);
  });
});
