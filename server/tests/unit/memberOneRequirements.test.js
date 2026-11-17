import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { emailMatchesRole } from '../../src/controllers/authController.js';
import Role from '../../src/data/enums/role.enum.js';
import { buildMandatoryCourseCandidates } from '../../src/services/mandatoryCourseCandidates.js';
import { coordinatorEventCopy, studentEventCopy } from '../../src/services/notificationService.js';
import { buildCalendarEvent } from '../../src/controllers/calendarController.js';

describe('Member 1 requirement logic', () => {
  it('matches student and staff account domains to their roles', () => {
    assert.equal(emailMatchesRole('person@student.guc.edu.eg', Role.NORMAL_STUDENT), true);
    assert.equal(emailMatchesRole('person@student.guc.edu.eg', Role.ADVISING_STUDENT), true);
    assert.equal(emailMatchesRole('person@guc.edu.eg', Role.ADVISOR), true);
    assert.equal(emailMatchesRole('person@guc.edu.eg', Role.COORDINATOR), true);
    assert.equal(emailMatchesRole('person@guc.edu.eg', Role.ADMINISTRATOR), true);
    assert.equal(emailMatchesRole('person@example.com', Role.NORMAL_STUDENT), false);
    assert.equal(emailMatchesRole('person@student.guc.edu.eg', Role.ADVISOR), false);
  });

  it('keeps failed and unattended courses mandatory unless completed or approved for removal', () => {
    const records = [{ academicYear: '2025/2026', courses: [
      { course: { _id: 'failed', code: 'CS1' }, status: 'failed' },
      { course: { _id: 'missed', code: 'CS2' }, status: 'unattended' },
      { course: { _id: 'removed', code: 'CS3' }, status: 'failed' },
      { course: { _id: 'completed', code: 'CS4' }, status: 'completed' }
    ] }];
    const candidates = buildMandatoryCourseCandidates(records, new Set(['removed']));
    assert.deepEqual(candidates.map(({ course }) => course.code), ['CS1', 'CS2']);
    assert.equal(candidates.every(candidate => candidate.mandatory), true);
  });

  it('defines student-facing copy for schedule and slot-change events', () => {
    assert.ok(studentEventCopy.normal_student.schedule_processed);
    assert.ok(studentEventCopy.normal_student.schedule_reopened);
    assert.ok(studentEventCopy.advising_student.schedule_review);
    assert.ok(studentEventCopy.advising_student.slot_change_decision);
    assert.ok(studentEventCopy.advising_student.extra_hours_decision);
    assert.ok(studentEventCopy.advising_student.graduation_plan_decision);
  });

  it('defines coordinator notifications for submitted graduation plans and pending requests', () => {
    assert.ok(coordinatorEventCopy.graduation_plan_submitted);
    assert.ok(coordinatorEventCopy.exit_exam_pending);
    assert.ok(coordinatorEventCopy.mandatory_course_removal_pending);
    assert.ok(coordinatorEventCopy.extra_hours_pending);
    assert.ok(coordinatorEventCopy.financial_reversal_pending);
  });

  it('creates a weekly calendar event within the term using the university timezone', () => {
    const event = buildCalendarEvent(
      { _id: 'schedule-1' },
      { teachingStartDate: '2026-09-01', teachingEndDate: '2026-12-31' },
      { code: 'CS101', name: 'Introduction to Computing' },
      { instructors: ['Dr. Example'] },
      { _id: 'slot-1', day: 'Sunday', startTime: '10:00', endTime: '11:30', type: 'lecture', groupNumber: '01', room: 'C7.101' }
    );
    assert.equal(event.summary, 'CS101 · Introduction to Computing');
    assert.equal(event.location, 'C7.101');
    assert.equal(event.start.timeZone, process.env.UNIVERSITY_TIMEZONE || 'Africa/Cairo');
    assert.equal(event.recurrence[0], 'RRULE:FREQ=WEEKLY;UNTIL=20261231T235959Z');
    assert.match(event.description, /Instructor: Dr\. Example/);
  });
});
