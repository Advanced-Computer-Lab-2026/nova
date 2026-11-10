import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

const API = process.env.API_URL ?? `http://localhost:${process.env.PORT ?? 5000}/api`;
const PASSWORD = process.env.SEED_PASSWORD ?? 'Nova@2026';

async function call(method, path, { token, body } = {}) {
  const response = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: response.status, data: await response.json().catch(() => ({})) };
}

async function login(email) {
  const result = await call('POST', '/auth/login', { body: { email, password: PASSWORD } });
  assert.equal(result.status, 200, `Seeded API login failed for ${email}`);
  return result.data.token;
}

async function findEligibleFixture(token) {
  const termsResult = await call('GET', '/advising-course-eligibility/terms', { token });
  assert.equal(termsResult.status, 200);
  const studentIds = ['61-1001', '61-1002', '61-1003', '61-1004', '61-1005', '61-1006', '61-1007', '61-1008', '61-1009', '61-1010'];

  for (const term of termsResult.data.terms) {
    for (const studentId of studentIds) {
      const result = await call('GET', `/advising-course-eligibility/students/${encodeURIComponent(studentId)}/courses?termId=${encodeURIComponent(term._id)}`, { token });
      if (result.status === 200 && result.data.courses?.length) {
        return {
          studentId,
          termId: String(term._id),
          course: result.data.courses[0],
          eligibleOfferingIds: result.data.courses.map((course) => course.offeringId)
        };
      }
    }
  }

  assert.fail('Seeded API data must include an eligible advising student course for an academic term.');
}

describe('Req75 eligible offering slots API', () => {
  it('allows Advisors and Coordinators and returns every slot with its remaining capacity', async () => {
    const advisor = await login('advisor2.nova@guc.edu.eg');
    const coordinator = await login('coordinator.nova@guc.edu.eg');
    const fixture = await findEligibleFixture(advisor);
    const path = `/advising-course-eligibility/students/${encodeURIComponent(fixture.studentId)}/offerings/${fixture.course.offeringId}/slots?termId=${encodeURIComponent(fixture.termId)}`;
    const [advisorResult, coordinatorResult] = await Promise.all([
      call('GET', path, { token: advisor }),
      call('GET', path, { token: coordinator })
    ]);

    assert.equal(advisorResult.status, 200);
    assert.equal(coordinatorResult.status, 200);
    const offering = advisorResult.data.offering;
    assert.equal(offering.offeringId, fixture.course.offeringId);
    assert.equal(offering.course.code, fixture.course.code);
    assert.deepEqual(coordinatorResult.data, advisorResult.data);
    assert.ok(Array.isArray(offering.slots));

    const admin = await login('admin.nova@guc.edu.eg');
    const source = await call('GET', `/course-offerings/${encodeURIComponent(fixture.course.offeringId)}`, { token: admin });
    assert.equal(source.status, 200);
    const sourceSlots = source.data.data.slots;
    assert.equal(offering.slots.length, sourceSlots.length);
    const details = ['type', 'groupNumber', 'day', 'startTime', 'endTime', 'room', 'maximumCapacity', 'assignedStudentCount'];
    for (let index = 0; index < sourceSlots.length; index += 1) {
      const expected = sourceSlots[index];
      const actual = offering.slots[index];
      for (const field of details) assert.equal(actual[field], expected[field], `Slot ${index} ${field}`);
      assert.equal(actual.remainingCapacity, expected.maximumCapacity - expected.assignedStudentCount);
      if (expected.assignedStudentCount === expected.maximumCapacity) assert.equal(actual.remainingCapacity, 0);
    }

    const types = new Set(offering.slots.map((slot) => slot.type));
    for (const type of types) assert.ok(['lecture', 'tutorial', 'lab'].includes(type));
  });

  it('rejects unauthenticated and unauthorized roles', async () => {
    const advisor = await login('advisor2.nova@guc.edu.eg');
    const fixture = await findEligibleFixture(advisor);
    const path = `/advising-course-eligibility/students/${encodeURIComponent(fixture.studentId)}/offerings/${fixture.course.offeringId}/slots?termId=${encodeURIComponent(fixture.termId)}`;
    const [anonymous, student] = await Promise.all([
      call('GET', path),
      login('student02.nova@student.guc.edu.eg').then((token) => call('GET', path, { token }))
    ]);
    assert.equal(anonymous.status, 401);
    assert.equal(student.status, 403);
  });

  it('rejects malformed IDs and valid offerings outside the student eligibility result', async () => {
    const advisor = await login('advisor2.nova@guc.edu.eg');
    const admin = await login('admin.nova@guc.edu.eg');
    const fixture = await findEligibleFixture(advisor);
    const base = `/advising-course-eligibility/students/${encodeURIComponent(fixture.studentId)}/offerings`;
    const term = `?termId=${encodeURIComponent(fixture.termId)}`;
    const malformed = await call('GET', `${base}/not-an-object-id/slots${term}`, { token: advisor });
    const allOfferings = await call('GET', `/course-offerings?termId=${encodeURIComponent(fixture.termId)}`, { token: admin });
    assert.equal(allOfferings.status, 200);
    const ineligibleOffering = allOfferings.data.offerings.find((offering) =>
      offering.isPublished && !fixture.eligibleOfferingIds.includes(String(offering._id))
    );
    assert.ok(ineligibleOffering, 'Test data must include a published course offering outside this student’s eligible results.');
    const ineligible = await call('GET', `${base}/${encodeURIComponent(ineligibleOffering._id)}/slots${term}`, { token: advisor });
    assert.equal(malformed.status, 400);
    assert.equal(ineligible.status, 404);
  });

  it('does not change the student schedule or offering capacity counters', async () => {
    const advisor = await login('advisor2.nova@guc.edu.eg');
    const admin = await login('admin.nova@guc.edu.eg');
    const fixture = await findEligibleFixture(advisor);
    const endpoint = `/advising-course-eligibility/students/${encodeURIComponent(fixture.studentId)}/offerings/${fixture.course.offeringId}/slots?termId=${encodeURIComponent(fixture.termId)}`;
    const schedulePath = `/schedules/students/${encodeURIComponent(fixture.studentId)}`;
    const offeringPath = `/course-offerings/${encodeURIComponent(fixture.course.offeringId)}`;
    const beforeSchedule = await call('GET', schedulePath, { token: advisor });
    const beforeOffering = await call('GET', offeringPath, { token: admin });
    assert.equal(beforeOffering.status, 200);

    const result = await call('GET', endpoint, { token: advisor });
    assert.equal(result.status, 200);

    const afterSchedule = await call('GET', schedulePath, { token: advisor });
    const afterOffering = await call('GET', offeringPath, { token: admin });
    assert.equal(afterOffering.status, 200);
    assert.deepEqual(afterSchedule, beforeSchedule);
    assert.deepEqual(afterOffering.data.data.slots.map((slot) => slot.assignedStudentCount), beforeOffering.data.data.slots.map((slot) => slot.assignedStudentCount));
  });
});
