import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import Notification from '../../src/models/Notification.js';
import StudentSchedule from '../../src/models/StudentSchedule.js';
import User from '../../src/models/User.js';
import { sendAdvisingDeadlineReminders } from '../../src/services/advisingDeadlineReminders.js';

const query = value => {
  const chain = { populate: () => chain, select: () => chain, lean: async () => value };
  return chain;
};

describe('Req 121 advising deadline reminders', () => {
  afterEach(() => mock.restoreAll());

  it('notifies the assigned Advisor and active Coordinators once at the reminder cutoff', async () => {
    const schedule = {
      _id: 'schedule-1', status: 'draft',
      term: { academicYear: '2026/2027', season: 'winter', advisingDeadline: new Date('2026-11-13T20:00:00Z') },
      student: { fullName: 'Student Example', role: 'advising_student', student: { assignedAdvisor: 'advisor-1' } }
    };
    mock.method(StudentSchedule, 'find', () => query([schedule]));
    mock.method(User, 'find', () => query([{ _id: 'coordinator-1' }]));
    const inserted = new Set();
    const attempts = [];
    mock.method(Notification, 'findOneAndUpdate', async (filter, update, options) => {
      attempts.push({ filter, update, options });
      if (inserted.has(filter.dedupeKey)) return null;
      inserted.add(filter.dedupeKey);
      return { _id: filter.dedupeKey };
    });

    const now = new Date('2026-11-10T16:00:00Z');
    assert.equal(await sendAdvisingDeadlineReminders(now), 2);
    assert.equal(await sendAdvisingDeadlineReminders(now), 0);
    assert.deepEqual(new Set(attempts.map(({ update }) => String(update.$setOnInsert.recipient))), new Set(['advisor-1', 'coordinator-1']));
    assert.ok(attempts.every(({ filter, options }) => filter.dedupeKey.startsWith('advising-deadline:schedule-1:3:') && options.upsert));
    assert.ok(attempts[0].update.$setOnInsert.message.includes('3 days'));
  });

  it('does not remind a processed schedule or outside configured reminder days', async () => {
    let scheduleFilter;
    mock.method(StudentSchedule, 'find', filter => { scheduleFilter = filter; return query([]); });
    mock.method(User, 'find', () => query([{ _id: 'coordinator-1' }]));
    mock.method(Notification, 'findOneAndUpdate', async () => { throw new Error('No notification should be created'); });
    assert.equal(await sendAdvisingDeadlineReminders(new Date('2026-11-10T12:00:00Z')), 0);
    assert.deepEqual(scheduleFilter.status.$in, ['draft', 'ready_for_student_review']);
  });
});
