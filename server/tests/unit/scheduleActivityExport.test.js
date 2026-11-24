import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import ScheduleActivity from '../../src/models/ScheduleActivity.js';
import User from '../../src/models/User.js';
import { exportScheduleActivity, scheduleActivityToCsv } from '../../src/controllers/scheduleActivityController.js';

const entries = [
  { _id: '2', studentId: '61-2001', action: 'reopened', scheduleVersion: 2, staffFullName: 'Mona "M" Adel', staffEmail: 'mona.adel@guc.edu.eg', staffRole: 'coordinator', occurredAt: new Date('2026-11-10T21:30:00Z'), reopeningReason: 'Clash, fixed' },
  { _id: '1', studentId: '64-12345', action: 'processed', scheduleVersion: 1, staffFullName: 'Hany Mostafa', staffEmail: 'coordinator.nova@guc.edu.eg', staffRole: 'coordinator', occurredAt: new Date('2026-10-01T10:00:00Z') }
];

// Calls the export with the given query, without a real database.
async function callExport(query, { role = 'coordinator' } = {}) {
  let usedFilter;
  mock.method(User, 'find', () => ({ distinct: async () => ['student-1'] }));
  mock.method(ScheduleActivity, 'find', (filter) => {
    usedFilter = filter;
    const chain = { sort: () => chain, lean: async () => entries };
    return chain;
  });
  const res = {
    statusCode: 200, headers: {}, body: undefined,
    status(code) { this.statusCode = code; return this; },
    setHeader(name, value) { this.headers[name] = value; },
    json(body) { this.body = body; return this; },
    send(body) { this.body = body; return this; }
  };
  await exportScheduleActivity({ user: { role }, query }, res, (error) => { throw error; });
  return { res, filter: usedFilter };
}

describe('Req 126 export schedule activity history', () => {
  afterEach(() => mock.restoreAll());

  it('downloads a CSV file with a header row and one row per entry', async () => {
    const { res } = await callExport({});
    assert.equal(res.statusCode, 200);
    assert.match(res.headers['Content-Type'], /^text\/csv/);
    assert.match(res.headers['Content-Disposition'], /attachment; filename="schedule-activity-history-\d{4}-\d{2}-\d{2}\.csv"/);
    const lines = res.body.replace('﻿', '').trim().split('\r\n');
    assert.equal(lines.length, 3);
    assert.equal(lines[0], '"Student ID","Action","Schedule version","Staff full name","Staff GUC email","Staff role","Date and time","Reopening reason"');
  });

  it('writes each entry in Cairo time, with quotes and commas kept safe', async () => {
    const { res } = await callExport({});
    const lines = res.body.replace('﻿', '').trim().split('\r\n');
    assert.equal(lines[1], '"61-2001","Schedule reopened","2","Mona ""M"" Adel","mona.adel@guc.edu.eg","coordinator","10 Nov 2026, 23:30","Clash, fixed"');
    assert.equal(lines[2], '"64-12345","Schedule processed","1","Hany Mostafa","coordinator.nova@guc.edu.eg","coordinator","1 Oct 2026, 13:00",""');
  });

  it('exports only what matches the current filters and search', async () => {
    const { filter } = await callExport({ action: 'reopened', from: '2026-11-01T00:00:00Z', search: 'mona' });
    assert.equal(filter.action, 'reopened');
    assert.deepEqual(filter.occurredAt, { $gte: new Date('2026-11-01T00:00:00Z') });
    assert.ok(filter.$and[0].$or[1].staffFullName.test('Mona Adel'));
  });

  it('stops spreadsheet formulas from running', () => {
    const csv = scheduleActivityToCsv([{ ...entries[1], staffFullName: '=HYPERLINK("x")', reopeningReason: '+1' }]);
    assert.match(csv, /"'=HYPERLINK\(""x""\)"/);
    assert.match(csv, /"'\+1"/);
  });

  it('refuses invalid filters', async () => {
    assert.equal((await callExport({ action: 'deleted' })).res.statusCode, 400);
  });

  it('is only available to Coordinators and Administrators', async () => {
    assert.equal((await callExport({}, { role: 'advisor' })).res.statusCode, 403);
    assert.equal((await callExport({}, { role: 'administrator' })).res.statusCode, 200);
  });
});
