// Integration tests for requirements 28, 29, 30 and 34.
//
// They call the running API and use the seeded accounts, so before running:
//   1. node src/data/seed.js        (once, creates terms, offerings, students)
//   2. npm run dev                  (in another terminal, server on PORT from .env)
//   3. npm run test:schedule
//
// The test creates one template and moves one student, then puts everything back.
import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { applyMongoDnsServers } from '../src/config/db.js';
import ScheduleTemplate from '../src/models/ScheduleTemplate.js';

const API = process.env.API_URL ?? `http://localhost:${process.env.PORT ?? 5000}/api`;
const PASSWORD = process.env.SEED_PASSWORD ?? 'Nova@2026';
const COORDINATOR = 'coordinator.nova@guc.edu.eg';
const CS3_STUDENT = { email: 'student11.nova@student.guc.edu.eg', studentId: '61-2001' }; // CS, semester 3
const DMET5_STUDENT = { studentId: '61-2003' }; // DMET, semester 5
const TEST_GROUP = `T${Date.now().toString().slice(-6)}`;

async function call(method, path, { token, body } = {}) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  return { status: response.status, data: await response.json().catch(() => ({})) };
}

const login = async (email) => {
  const { status, data } = await call('POST', '/auth/login', { body: { email, password: PASSWORD } });
  assert.equal(status, 200, `Login failed for ${email}. Did you run the seed?`);
  return data.token;
};

// First slot of every type for each offering (the seed gives each cohort a clash-free grid).
const coursesFrom = (offerings) =>
  offerings.map((offering) => ({
    offering: offering.id,
    selectedSlots: ['lecture', 'tutorial', 'lab']
      .map((type) => offering.slots.find((slot) => slot.type === type)?.id)
      .filter(Boolean)
  }));

describe('Requirements 28, 29, 30 and 34', () => {
  let coordinator;
  let student;
  let termId;
  let offerings;
  let templateId;
  let originalTemplateId;

  before(async () => {
    coordinator = await login(COORDINATOR);
    student = await login(CS3_STUDENT.email);

    const options = await call('GET', '/coordinator/schedule-templates/form-options', { token: coordinator });
    assert.equal(options.status, 200);
    // The database can hold several terms (teammates add their own), so use the first one
    // that really has published CS semester 3 offerings, which is the seeded term.
    for (const term of options.data.terms) {
      const result = await call('GET', `/coordinator/schedule-templates/offerings?term=${term.id}&major=CS&semester=3`, {
        token: coordinator
      });
      assert.equal(result.status, 200);
      if (result.data.offerings.length > 0) {
        termId = term.id;
        offerings = result.data.offerings;
        break;
      }
    }
    assert.ok(offerings?.length > 0, 'No term has published CS semester 3 offerings. Run the seed.');

    const students = await call('GET', `/coordinator/schedule-students?term=${termId}&search=${CS3_STUDENT.studentId}`, {
      token: coordinator
    });
    originalTemplateId = students.data.students[0]?.currentTemplateId;
  });

  after(async () => {
    // Put the student back in their original group, then delete the test template.
    if (originalTemplateId) {
      await call('PUT', `/coordinator/students/${CS3_STUDENT.studentId}/schedule`, {
        token: coordinator,
        body: { templateId: originalTemplateId }
      });
    }
    if (templateId && process.env.MONGO_URI) {
      applyMongoDnsServers();
      await mongoose.connect(process.env.MONGO_URI, { dbName: process.env.DB_NAME || 'nova' });
      await ScheduleTemplate.deleteOne({ _id: templateId });
      await mongoose.disconnect();
    } else if (templateId) {
      console.warn(`MONGO_URI not set: delete the test template (group ${TEST_GROUP}) by hand.`);
    }
  });

  it('rejects calls without a login (401) and with the wrong role (403)', async () => {
    assert.equal((await call('GET', '/coordinator/schedule-templates')).status, 401);
    assert.equal((await call('POST', '/coordinator/schedule-templates', { body: {} })).status, 401);
    assert.equal((await call('GET', '/student/schedule/eligible-groups')).status, 401);
    assert.equal((await call('GET', '/coordinator/schedule-templates', { token: student })).status, 403);
    assert.equal((await call('GET', '/student/schedule/eligible-groups', { token: coordinator })).status, 403);
  });

  it('28: creates a template for CS semester 3', async () => {
    const { status, data } = await call('POST', '/coordinator/schedule-templates', {
      token: coordinator,
      body: { term: termId, major: 'CS', semester: 3, groupNumber: TEST_GROUP, courses: coursesFrom(offerings) }
    });
    assert.equal(status, 201, JSON.stringify(data));
    assert.equal(data.template.groupNumber, TEST_GROUP);
    assert.equal(data.template.assignedStudentCount, 0);
    assert.equal(data.template.courses.length, offerings.length);
    templateId = data.template.id;
  });

  it('28: rejects a duplicate group, a bad semester, no courses and a repeated course', async () => {
    const base = { term: termId, major: 'CS', semester: 3, groupNumber: TEST_GROUP, courses: coursesFrom(offerings) };
    assert.equal((await call('POST', '/coordinator/schedule-templates', { token: coordinator, body: base })).status, 409);
    assert.equal((await call('POST', '/coordinator/schedule-templates', { token: coordinator, body: { ...base, groupNumber: 'X1', semester: 0 } })).status, 400);
    assert.equal((await call('POST', '/coordinator/schedule-templates', { token: coordinator, body: { ...base, groupNumber: 'X2', courses: [] } })).status, 400);
    const twice = [base.courses[0], base.courses[0]];
    assert.equal((await call('POST', '/coordinator/schedule-templates', { token: coordinator, body: { ...base, groupNumber: 'X3', courses: twice } })).status, 400);
  });

  it('29: updates an unassigned template (group number and courses)', async () => {
    const renamed = `${TEST_GROUP}b`;
    let result = await call('PUT', `/coordinator/schedule-templates/${templateId}`, {
      token: coordinator,
      body: { groupNumber: renamed }
    });
    assert.equal(result.status, 200, JSON.stringify(result.data));
    assert.equal(result.data.template.groupNumber, renamed);

    result = await call('PUT', `/coordinator/schedule-templates/${templateId}`, {
      token: coordinator,
      body: { courses: coursesFrom(offerings.slice(0, 1)) }
    });
    assert.equal(result.status, 200, JSON.stringify(result.data));
    assert.equal(result.data.template.courses.length, 1);

    // restore the full course list for the swap test
    result = await call('PUT', `/coordinator/schedule-templates/${templateId}`, {
      token: coordinator,
      body: { courses: coursesFrom(offerings) }
    });
    assert.equal(result.status, 200);
  });

  it('29: returns 404 for an unknown template and 400 for a bad ID', async () => {
    assert.equal((await call('PUT', '/coordinator/schedule-templates/000000000000000000000000', { token: coordinator, body: { groupNumber: '9' } })).status, 404);
    assert.equal((await call('PUT', '/coordinator/schedule-templates/not-an-id', { token: coordinator, body: { groupNumber: '9' } })).status, 400);
  });

  it('30: assigns a CS semester 3 student to the new group', async () => {
    const { status, data } = await call('PUT', `/coordinator/students/${CS3_STUDENT.studentId}/schedule`, {
      token: coordinator,
      body: { templateId }
    });
    assert.equal(status, 200, JSON.stringify(data));

    const list = await call('GET', `/coordinator/schedule-students?term=${termId}&search=${CS3_STUDENT.studentId}`, { token: coordinator });
    assert.equal(list.data.students[0].currentTemplateId, templateId);
  });

  it('30: assigning the same group again is a 409, a wrong cohort is a 400', async () => {
    const same = await call('PUT', `/coordinator/students/${CS3_STUDENT.studentId}/schedule`, { token: coordinator, body: { templateId } });
    assert.equal(same.status, 409);

    const wrongCohort = await call('PUT', `/coordinator/students/${DMET5_STUDENT.studentId}/schedule`, { token: coordinator, body: { templateId } });
    assert.equal(wrongCohort.status, 400);
    assert.match(wrongCohort.data.message, /semester/i);
  });

  it('29: locks courses once a student is assigned, but still allows renaming', async () => {
    const locked = await call('PUT', `/coordinator/schedule-templates/${templateId}`, {
      token: coordinator,
      body: { courses: coursesFrom(offerings.slice(0, 1)) }
    });
    assert.equal(locked.status, 409);

    const rename = await call('PUT', `/coordinator/schedule-templates/${templateId}`, {
      token: coordinator,
      body: { groupNumber: TEST_GROUP }
    });
    assert.equal(rename.status, 200);
    assert.equal(rename.data.template.isLocked, true);
  });

  it('34: the student sees the other group with the same courses, not their own', async () => {
    // The student is now in the test group, so their original group is the eligible swap.
    const { status, data } = await call('GET', '/student/schedule/eligible-groups', { token: student });
    assert.equal(status, 200, JSON.stringify(data));
    assert.equal(data.currentGroupNumber, TEST_GROUP);
    assert.ok(!data.groups.some((g) => g.templateId === templateId), 'own group must not be listed');

    if (originalTemplateId) {
      const original = data.groups.find((g) => g.templateId === originalTemplateId);
      assert.ok(original, 'the original group should be eligible');
      for (const course of original.courses) {
        assert.ok(course.courseCode && course.courseName);
        assert.ok(course.slots.length > 0);
        for (const slot of course.slots) {
          assert.ok(slot.day && slot.startTime && slot.endTime && slot.room !== undefined);
        }
      }
    }
  });
});
