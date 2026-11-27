import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import mongoose from 'mongoose';
import { isExtraHoursActivated, quoteExtraHours, transitionExtraHours } from '../../src/services/extraHoursRules.js';
import { buildExtraHoursQuote, findVisibleRequest, graduationEvidence, scopeFor } from '../../src/services/extraHoursService.js';
import { decideExtraHours, listExtraHours, withdrawExtraHours } from '../../src/controllers/extraHoursController.js';
import ExtraHoursRequest from '../../src/models/ExtraHoursRequest.js';
import User from '../../src/models/User.js';
import Course from '../../src/models/Course.js';
import AcademicTerm from '../../src/models/AcademicTerm.js';
import AcademicRecord from '../../src/models/AcademicRecord.js';
import GraduationPlan from '../../src/models/GraduationPlan.js';
import StudentSchedule from '../../src/models/StudentSchedule.js';
import ExitExamRequest from '../../src/models/ExitExamRequest.js';
import { getActivatedExtraHours } from '../../src/services/scheduleCreditHoursService.js';
import router from '../../src/routes/extraHoursRoutes.js';

const id = () => String(new mongoose.Types.ObjectId());
const course = (hours, code = 'TEST') => ({ _id: id(), code, name: code, creditHours: hours, offeringSeasons: ['winter'] });
const base = () => ({ courses: [course(3)], repeatedCourseIds: new Set(), scheduledCourses: [course(28)], requestedHours: 3, standardHours: 30, onProbation: false, graduatingWithinOneYear: false });
const chain = value => ({ select() { return this; }, sort() { return this; }, skip() { return this; }, limit() { return this; }, populate() { return this; }, lean: async () => value });
const response = () => ({ code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } });
afterEach(() => mock.restoreAll());

describe('Req 83: eligibility and itemized prices', () => {
  it('charges 1000 per repeated hour and 800 per new hour', () => {
    const repeated = course(2, 'OLD');
    const result = quoteExtraHours({ ...base(), courses: [repeated, course(1, 'NEW')], repeatedCourseIds: new Set([repeated._id]) });
    assert.equal(result.totalCost, 2800);
    assert.deepEqual(result.items.map(item => [item.pricePerHour, item.subtotal]), [[1000, 2000], [800, 800]]);
  });
  it('refuses probation, including a graduating student', () => {
    assert.throws(() => quoteExtraHours({ ...base(), onProbation: true, graduatingWithinOneYear: true }), /Probation/);
    assert.throws(() => quoteExtraHours({ ...base(), onProbation: null }), /GPA/);
  });
  it('allows exactly three hours above the standard load', () => {
    const result = quoteExtraHours({ ...base(), scheduledCourses: [course(30)] });
    assert.equal(result.eligibility.totalHours, 33);
    assert.equal(result.eligibility.maximumHours, 33);
  });
  it('rejects four hours above standard when not graduating', () => {
    assert.throws(() => quoteExtraHours({ ...base(), courses: [course(4)], scheduledCourses: [course(30)], requestedHours: 4 }), /at most 33/);
  });
  it('lets a graduating student reach 34 but never 35', () => {
    const input = { ...base(), standardHours: 24, scheduledCourses: [course(24)], graduatingWithinOneYear: true };
    assert.equal(quoteExtraHours({ ...input, courses: [course(10)], requestedHours: 10 }).eligibility.totalHours, 34);
    assert.throws(() => quoteExtraHours({ ...input, courses: [course(11)], requestedHours: 11 }), /at most 34/);
  });
  it('applies the absolute 34 cap even to a non-graduating student', () => {
    assert.throws(() => quoteExtraHours({ ...base(), standardHours: 34, scheduledCourses: [course(34)] }), /at most 34/);
  });
  it('counts a requested course already in the draft only once', () => {
    const requested = course(3);
    const result = quoteExtraHours({ ...base(), courses: [requested], scheduledCourses: [course(28), requested] });
    assert.equal(result.eligibility.totalHours, 31);
  });
  it('requires the stated requested hours to match the actual courses', () => {
    for (const hours of [1, 4, '3', 2.5, undefined]) assert.throws(() => quoteExtraHours({ ...base(), requestedHours: hours }), /must match/);
  });
  it('rejects duplicated courses, missing course data and unnecessary extra hours', () => {
    const input = base();
    assert.throws(() => quoteExtraHours({ ...input, courses: [input.courses[0], input.courses[0]] }), /distinct/);
    assert.throws(() => quoteExtraHours({ ...input, scheduledCourses: [null] }), /missing valid/);
    assert.throws(() => quoteExtraHours({ ...input, scheduledCourses: [course(20)] }), /not needed/);
  });
});

describe('Reqs 87, 95, 96: decisions and withdrawal', () => {
  it('approval awaits payment choice and records the response without activating a schedule', () => {
    const result = transitionExtraHours({ decision: 'pending' }, 'approved', 'coordinator', ' Confirmed ');
    assert.equal(result.settlementStatus, 'awaiting_payment_choice');
    assert.equal(result.active, true);
    assert.equal(result.responseNote, 'Confirmed');
    assert.equal(result.event.decision, 'approved');
    assert.equal(result.event.actor, 'coordinator');
    assert.equal('courses' in result, false);
    assert.equal('approvedExtraHours' in result, false);
  });
  it('activates extra hours only after paid or confirmed deferral settlement states', async () => {
    let query;
    mock.method(ExtraHoursRequest, 'find', value => {
      query = value;
      return { select() { return this; }, lean: async () => [{ requestedHours: 2 }, { requestedHours: 3 }] };
    });
    const total = await getActivatedExtraHours(id(), id());
    assert.equal(total, 5);
    assert.deepEqual(query.settlementStatus, { $in: ['paid', 'deferred_to_next_installment'] });
    assert.equal(query.active, true);
    assert.equal(query.decision, 'approved');
    assert.equal(isExtraHoursActivated({ active: true, decision: 'approved', settlementStatus: 'awaiting_payment_choice' }), false);
    assert.equal(isExtraHoursActivated({ active: true, decision: 'approved', settlementStatus: 'paid' }), true);
    assert.equal(isExtraHoursActivated({ active: true, decision: 'approved', settlementStatus: 'deferred_to_next_installment' }), true);
    assert.equal(isExtraHoursActivated({ active: true, decision: 'approved', settlementStatus: 'failed' }), false);
  });
  it('requires response notes for both approval and rejection', () => {
    for (const decision of ['approved', 'rejected']) {
      for (const note of ['', '  ', 'a'.repeat(2001)]) assert.throws(() => transitionExtraHours({ decision: 'pending' }, decision, 'actor', note), /response note/);
    }
  });
  it('withdrawal preserves history and releases the active-request slot', () => {
    const result = transitionExtraHours({ decision: 'pending' }, 'withdrawn', 'advisor');
    assert.equal(result.decision, 'withdrawn');
    assert.equal(result.active, false);
    assert.equal(result.event.action, 'withdrawn');
  });
  it('an approved, rejected or withdrawn request cannot be withdrawn or decided again', () => {
    for (const decision of ['approved', 'rejected', 'withdrawn']) {
      for (const action of ['approved', 'rejected', 'withdrawn']) assert.throws(() => transitionExtraHours({ decision }, action, 'actor', 'Note'), /Only a pending/);
    }
    for (const settlementStatus of ['paid', 'deferred_to_next_installment']) assert.throws(() => transitionExtraHours({ decision: 'approved', settlementStatus }, 'withdrawn', 'actor'), /Only a pending/);
  });
});

function quoteContext({ gpa = 2, assigned = true } = {}) {
  const advisor = id(), student = id(), term = id();
  const requested = course(3);
  mock.method(User, 'findOne', () => chain({ _id: student, role: 'advising_student', isActive: true, student: { studentId: '61-1001', currentSemester: 5, major: 'CS', gpa, assignedAdvisor: assigned ? advisor : id() } }));
  mock.method(AcademicTerm, 'findById', () => chain({ _id: term, season: 'winter', endDate: new Date('2099-01-01') }));
  mock.method(Course, 'find', () => chain([requested]));
  mock.method(AcademicRecord, 'find', () => chain([]));
  mock.method(GraduationPlan, 'find', () => chain([]));
  mock.method(StudentSchedule, 'findOne', () => chain({ courses: [{ course: course(28) }] }));
  return { advisor, body: { studentId: '61-1001', termId: term, courseIds: [requested._id], requestedHours: 3 } };
}

describe('Server-derived quotes and scope', () => {
  it('ignores forged client price, probation and graduation flags', async () => {
    const { advisor, body } = quoteContext();
    const result = await buildExtraHoursQuote({ ...body, totalCost: 1, graduatingWithinOneYear: true, standardHours: 100 }, advisor);
    assert.equal(result.totalCost, 2400);
    assert.equal(result.eligibility.standardHours, 30);
    assert.equal(result.eligibility.graduatingWithinOneYear, false);
  });
  it('checks the student assignment at submission', async () => {
    const { advisor, body } = quoteContext({ assigned: false });
    await assert.rejects(buildExtraHoursQuote(body, advisor), error => error.statusCode === 403);
  });
  it('reads GPA from the database rather than trusting the browser', async () => {
    const { advisor, body } = quoteContext({ gpa: 4 });
    await assert.rejects(buildExtraHoursQuote({ ...body, onProbation: false }, advisor), /Probation/);
  });
  it('keeps student and advisor access scoped to their own records', async () => {
    assert.deepEqual(scopeFor({ role: 'advising_student', _id: 'S' }), { student: 'S' });
    assert.deepEqual(scopeFor({ role: 'advisor', _id: 'A' }), { requestedBy: 'A' });
    assert.deepEqual(scopeFor({ role: 'coordinator' }), {});
    let query;
    mock.method(ExtraHoursRequest, 'findOne', value => { query = value; return chain(null); });
    await assert.rejects(findVisibleRequest(id(), { role: 'advising_student', _id: 'S' }), /not found/);
    assert.equal(query.student, 'S');
  });
});

describe('Graduation evidence for the higher limit', () => {
  const now = new Date('2026-11-16T12:00:00Z');
  function setup({ endDate = '2027-07-01', coverAll = true, exit = false } = {}) {
    const remaining = course(3);
    const other = course(3);
    const student = { _id: id(), student: { studentId: '61-1001' } };
    const records = [{ academicYear: '2026/2027', courses: [{ course: remaining, status: 'remaining' }, { course: other, status: exit ? 'failed' : 'remaining' }] }];
    const plan = { _id: id(), exitExamCourse: exit ? other._id : undefined, terms: [{ academicYear: '2026/2027', season: 'spring', courses: coverAll && !exit ? [remaining._id, other._id] : [remaining._id] }] };
    mock.method(GraduationPlan, 'find', query => { assert.equal(query.status, 'accepted'); return chain([plan]); });
    mock.method(AcademicTerm, 'find', () => chain([{ endDate }]));
    mock.method(ExitExamRequest, 'findApprovedForStudent', async () => exit ? { course: other._id } : null);
    return { student, records };
  }
  it('uses a complete accepted plan ending within twelve months', async () => {
    const { student, records } = setup();
    assert.match(await graduationEvidence(student, records, now), /final term ends 2027-07-01/);
  });
  it('does not trust incomplete plans or plans ending more than a year away', async () => {
    let input = setup({ coverAll: false });
    assert.equal(await graduationEvidence(input.student, input.records, now), null);
    mock.restoreAll();
    input = setup({ endDate: '2028-01-01' });
    assert.equal(await graduationEvidence(input.student, input.records, now), null);
  });
  it('respects a matching approved exit exam for the single failed course', async () => {
    const { student, records } = setup({ exit: true });
    assert.ok(await graduationEvidence(student, records, now));
  });
});

describe('Coordinator approval revalidation', () => {
  async function attempt({ gpa = 2, totalCost = 2400 } = {}) {
    const { advisor, body } = quoteContext({ gpa });
    const requestId = id();
    mock.method(ExtraHoursRequest, 'findOne', () => chain({ _id: requestId, studentNumber: body.studentId, term: { _id: body.termId }, requestedBy: { _id: advisor }, requestedHours: 3, items: [{ course: body.courseIds[0], creditHours: 3, pricePerHour: 800 }], totalCost, decision: 'pending' }));
    const write = mock.method(ExtraHoursRequest, 'findOneAndUpdate', async () => null);
    let failure;
    await decideExtraHours({ params: { id: requestId }, user: { _id: id(), role: 'coordinator' }, body: { decision: 'approved', note: 'Eligible' } }, response(), error => { failure = error; });
    return { write, failure };
  }
  it('blocks approval if the student has since entered probation', async () => {
    const { write, failure } = await attempt({ gpa: 4 });
    assert.match(failure.message, /Probation/);
    assert.equal(write.mock.callCount(), 0);
  });
  it('does not silently approve a different itemized price', async () => {
    const { write, failure } = await attempt({ totalCost: 1 });
    assert.match(failure.message, /prices changed/);
    assert.equal(write.mock.callCount(), 0);
  });
});

describe('Reqs 84–86: list search and filters', () => {
  it('combines all four filters with student ID and pagination', async () => {
    const advisor = id();
    let captured;
    mock.method(ExtraHoursRequest, 'find', query => {
      captured ??= query;
      return { ...chain([]), distinct: async () => [] };
    });
    mock.method(ExtraHoursRequest, 'countDocuments', async () => 0);
    mock.method(User, 'find', () => chain([]));
    const req = { user: { role: 'coordinator' }, query: { studentId: '61-1001', advisorId: advisor, decision: 'approved', settlementOption: 'next_installment', settlementStatus: 'deferred_to_next_installment', page: '2' } };
    const res = response();
    await listExtraHours(req, res, error => { throw error; });
    assert.deepEqual(captured, { studentNumber: '61-1001', requestedBy: advisor, decision: 'approved', settlementOption: 'next_installment', settlementStatus: 'deferred_to_next_installment' });
    assert.equal(res.body.page, 2);
  });
  it('rejects invalid decision and settlement filters and student-ID query objects', async () => {
    for (const query of [{ decision: 'made_up' }, { settlementStatus: 'made_up' }, { studentId: { $ne: '' } }, { page: '-1' }]) {
      let failure;
      await listExtraHours({ user: { role: 'coordinator' }, query }, response(), error => { failure = error; });
      assert.equal(failure.statusCode, 400);
    }
  });
});

describe('Conditional writes and route permissions', () => {
  it('withdraws only the author’s still-pending request and appends history', async () => {
    const requestId = id(), actor = id();
    const current = { _id: requestId, decision: 'pending' };
    mock.method(ExtraHoursRequest, 'findOne', () => chain(current));
    let match, update;
    mock.method(ExtraHoursRequest, 'findOneAndUpdate', async (query, value) => { match = query; update = value; return null; });
    let failure;
    await withdrawExtraHours({ params: { id: requestId }, user: { _id: actor, role: 'advisor' } }, response(), error => { failure = error; });
    assert.deepEqual(match, { _id: requestId, requestedBy: actor, decision: 'pending' });
    assert.equal(update.$push.history.action, 'withdrawn');
    assert.equal(failure.statusCode, 409);
  });
  it('rejects a decision that lost a race with withdrawal', async () => {
    const requestId = id();
    mock.method(ExtraHoursRequest, 'findOne', () => chain({ _id: requestId, decision: 'pending' }));
    let query;
    mock.method(ExtraHoursRequest, 'findOneAndUpdate', async value => { query = value; return null; });
    let failure;
    await decideExtraHours({ params: { id: requestId }, user: { _id: id(), role: 'coordinator' }, body: { decision: 'rejected', note: 'Not eligible' } }, response(), error => { failure = error; });
    assert.equal(query.decision, 'pending');
    assert.equal(failure.statusCode, 409);
  });
  it('restricts create/withdraw to Advisors and decisions to Coordinators', () => {
    for (const [path, method, allowed] of [['/', 'post', 'advisor'], ['/:id/withdraw', 'patch', 'advisor'], ['/:id/decision', 'patch', 'coordinator']]) {
      const route = router.stack.find(layer => layer.route?.path === path && layer.route.methods[method]).route;
      const guard = route.stack[0].handle;
      for (const role of ['advising_student', 'advisor', 'coordinator', 'administrator', 'normal_student']) {
        let called = false;
        const res = response();
        guard({ user: { role, isInAdvisingSystem: true } }, res, () => { called = true; });
        assert.equal(called, role === allowed, `${method} ${path}: ${role}`);
        if (!called) assert.equal(res.code, 403);
      }
    }
  });
});
