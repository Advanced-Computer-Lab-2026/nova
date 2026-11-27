import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { filterEligibleOfferings, toSlotAvailability } from '../src/services/eligibleCourseService.js';
const term = { _id: 'term-1', season: 'winter' };
const student = { student: { major: 'CS', currentSemester: 5 } };
const history = { completed: [{ courseId: 'done' }, { courseId: 'pre' }], remaining: [{ courseId: 'failed', status: 'failed' }, { courseId: 'away', status: 'unattended' }] };
function offering({ id, published = true, season = 'winter', semester = 5, major = 'CSEN', prerequisites = [], termId = 'term-1' } = {}) { return { _id: 'off-' + id, term: termId, isPublished: published, eligibleGroups: [{ major, semester }], course: { _id: id, code: id.toUpperCase(), name: id, creditHours: 3, courseType: 'core', recommendedSemester: semester, offeringSeasons: [season], prerequisites } }; }
describe('Req70 eligible course filtering', () => {
 it('excludes completed and failed or unattended mandatory candidates', () => { const result = filterEligibleOfferings({ offerings: [offering({ id: 'done' }), offering({ id: 'failed' }), offering({ id: 'away' })], term, student, history }); assert.deepEqual(result, []); });
 it('only lifts mandatory exclusion for courses with an approved Req69 removal', () => {
  const result = filterEligibleOfferings({
   offerings: [offering({ id: 'failed' }), offering({ id: 'away' }), offering({ id: 'unapproved' })],
   term, student,
   history: { ...history, remaining: [...history.remaining, { courseId: 'unapproved', status: 'failed' }] },
   approvedRemovalCourseIds: new Set(['failed', 'away'])
  });
  assert.deepEqual(result.map((course) => course.courseId), ['away', 'failed']);
 });
 it('keeps every other Req70 eligibility rule after an approved mandatory removal', () => {
  const result = filterEligibleOfferings({
   offerings: [offering({ id: 'failed', prerequisites: [{ _id: 'missing' }] }), offering({ id: 'failed', season: 'spring' }), offering({ id: 'failed', published: false }), offering({ id: 'failed', termId: 'term-2' }), offering({ id: 'failed', semester: 6 })],
   term, student, history,
   approvedRemovalCourseIds: new Set(['failed'])
  });
  assert.deepEqual(result, []);
 });
 it('excludes unmet prerequisites and includes satisfied prerequisites', () => { const result = filterEligibleOfferings({ offerings: [offering({ id: 'unmet', prerequisites: [{ _id: 'missing' }] }), offering({ id: 'satisfied', prerequisites: [{ _id: 'pre', code: 'PRE' }] })], term, student, history }); assert.deepEqual(result.map((c) => c.code), ['SATISFIED']); assert.equal(result[0].prerequisites[0].code, 'PRE'); });
 it('filters by selected season, published state and term', () => { const result = filterEligibleOfferings({ offerings: [offering({ id: 'spring', season: 'spring' }), offering({ id: 'hidden', published: false }), offering({ id: 'wrong', termId: 'term-2' }), offering({ id: 'winter' })], term, student, history }); assert.deepEqual(result.map((c) => c.code), ['WINTER']); });
 it('uses exact eligible major and semester progression', () => { const result = filterEligibleOfferings({ offerings: [offering({ id: 'right' }), offering({ id: 'next', semester: 6 }), offering({ id: 'other', major: 'DMET' })], term, student, history }); assert.deepEqual(result.map((c) => c.code), ['RIGHT']); });
 it('excludes courses already present in the selected term schedule', () => { const result = filterEligibleOfferings({ offerings: [offering({ id: 'scheduled' }), offering({ id: 'other' })], term, student, history, scheduledCourseIds: new Set(['scheduled']) }); assert.deepEqual(result.map((c) => c.courseId), ['other']); });
 it('returns empty results when no offerings qualify', () => { assert.deepEqual(filterEligibleOfferings({ offerings: [], term, student, history }), []); });
});

describe('Req75 offering slot availability', () => {
 it('returns the complete slot details and shows a full slot with zero remaining capacity', () => {
  const slot = toSlotAvailability({
   _id: 'slot-1', type: 'lecture', groupNumber: '01', day: 'Sunday', startTime: '10:00', endTime: '11:30', room: 'C7.101', maximumCapacity: 30, assignedStudentCount: 30
  });
  assert.deepEqual(slot, {
   slotId: 'slot-1', type: 'lecture', groupNumber: '01', day: 'Sunday', startTime: '10:00', endTime: '11:30', room: 'C7.101', maximumCapacity: 30, assignedStudentCount: 30, remainingCapacity: 0
  });
 });
});

import requireRole from '../src/middleware/requireRole.js';
import Role from '../src/data/enums/role.enum.js';
import { findEligibleCourses, EligibleCourseError } from '../src/services/eligibleCourseService.js';

describe('Req70 authorization and request validation', () => {
  it('allows Advisors and Coordinators and rejects other roles', () => {
    const check = requireRole(Role.ADVISOR, Role.COORDINATOR);
    for (const role of [Role.ADVISOR, Role.COORDINATOR]) {
      let nextCalled = false;
      const res = { status() { throw new Error('unexpected rejection'); }, json() { throw new Error('unexpected rejection'); } };
      check({ user: { role, isInAdvisingSystem: true } }, res, () => { nextCalled = true; });
      assert.equal(nextCalled, true);
    }
    let status;
    const res = { status(value) { status = value; return this; }, json() { return this; } };
    check({ user: { role: Role.NORMAL_STUDENT } }, res, () => assert.fail('unauthorized role passed'));
    assert.equal(status, 403);
  });
  it('returns a client error for a missing or malformed term id before querying data', async () => {
    await assert.rejects(findEligibleCourses({ studentIdentifier: '61-1001', termId: '' }), (error) => error instanceof EligibleCourseError && error.status === 400);
    await assert.rejects(findEligibleCourses({ studentIdentifier: '61-1001', termId: 'invalid' }), (error) => error instanceof EligibleCourseError && error.status === 400);
  });
});
