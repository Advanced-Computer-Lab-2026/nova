import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import ScheduleActivity from '../../src/models/ScheduleActivity.js';
import User from '../../src/models/User.js';
import { listScheduleActivity } from '../../src/controllers/scheduleActivityController.js';

// Calls the controller with the given query and returns the response plus the
// MongoDB filter it built, without touching a real database.
async function callList(query, role = 'coordinator') {
  let usedFilter;
  mock.method(User, 'find', () => ({ distinct: async () => ['student-1'] }));
  mock.method(ScheduleActivity, 'find', (filter) => {
    usedFilter = filter;
    const chain = { sort: () => chain, skip: () => chain, limit: () => chain, lean: async () => [] };
    return chain;
  });
  mock.method(ScheduleActivity, 'countDocuments', async () => 0);
  const res = { statusCode: 200, body: undefined, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
  await listScheduleActivity({ user: { role }, query }, res, (error) => { throw error; });
  return { res, filter: usedFilter };
}

describe('Req 124 schedule activity history filters', () => {
  afterEach(() => mock.restoreAll());

  it('lists every action when no filter is chosen', async () => {
    const { res, filter } = await callList({});
    assert.equal(res.statusCode, 200);
    assert.equal(filter.action, undefined);
    assert.equal(filter.occurredAt, undefined);
  });

  it('filters by action type', async () => {
    assert.equal((await callList({ action: 'processed' })).filter.action, 'processed');
    assert.equal((await callList({ action: 'reopened' })).filter.action, 'reopened');
  });

  it('rejects an unknown action type', async () => {
    const { res, filter } = await callList({ action: 'deleted' });
    assert.equal(res.statusCode, 400);
    assert.equal(filter, undefined);
  });

  it('filters by a date range, including both ends', async () => {
    const from = '2026-10-01T00:00:00.000Z';
    const to = '2026-10-31T23:59:59.999Z';
    const { filter } = await callList({ from, to });
    assert.deepEqual(filter.occurredAt, { $gte: new Date(from), $lte: new Date(to) });
  });

  it('accepts only a start date or only an end date', async () => {
    assert.deepEqual((await callList({ from: '2026-10-01T00:00:00Z' })).filter.occurredAt, { $gte: new Date('2026-10-01T00:00:00Z') });
    assert.deepEqual((await callList({ to: '2026-10-31T00:00:00Z' })).filter.occurredAt, { $lte: new Date('2026-10-31T00:00:00Z') });
  });

  it('combines the action type and date range', async () => {
    const { filter } = await callList({ action: 'reopened', from: '2026-10-01T00:00:00Z' });
    assert.equal(filter.action, 'reopened');
    assert.deepEqual(filter.occurredAt, { $gte: new Date('2026-10-01T00:00:00Z') });
  });

  it('rejects invalid dates and a start date after the end date', async () => {
    assert.equal((await callList({ from: 'not-a-date' })).res.statusCode, 400);
    const reversed = await callList({ from: '2026-12-01T00:00:00Z', to: '2026-01-01T00:00:00Z' });
    assert.equal(reversed.res.statusCode, 400);
    assert.equal(reversed.res.body.message, 'The start date must be on or before the end date.');
  });

  it('is only available to Coordinators and Administrators', async () => {
    assert.equal((await callList({}, 'advisor')).res.statusCode, 403);
    assert.equal((await callList({}, 'administrator')).res.statusCode, 200);
  });
});
