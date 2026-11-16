import { afterEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import User from '../../src/models/User.js';
import AcademicRecord from '../../src/models/AcademicRecord.js';
import MandatoryCourseRemoval from '../../src/models/MandatoryCourseRemoval.js';
import StudentSchedule from '../../src/models/StudentSchedule.js';
import CourseOffering from '../../src/models/CourseOffering.js';
import { getMandatorySelection, selectMandatoryCourses, requestMandatoryRemoval } from '../../src/controllers/mandatorySelectionController.js';

const sid = '507f1f77bcf86cd799439011', cid = '507f1f77bcf86cd799439012', did = '507f1f77bcf86cd799439013';
const course = { _id: cid, code: 'CSEN301', name: 'Test course', creditHours: 6, courseType: 'core' };
const query = value => ({ populate() { return this; }, lean: async () => value });
function setup() {
  mock.method(User, 'findOne', () => query({ _id: sid, student: { assignedAdvisor: 'advisor', currentSemester: 5, gpa: 2 } }));
  mock.method(AcademicRecord, 'find', () => query([{ courses: [{ course, status: 'failed' }] }]));
  mock.method(MandatoryCourseRemoval, 'find', () => query([]));
  return { params: { id: sid }, user: { role: 'advisor', _id: 'advisor' }, body: { scheduleId: did, courseIds: [cid], courseId: cid, reason: 'First makeup eligibility correction' } };
}
const response = () => ({ code: 200, status(code) { this.code = code; return this; }, json(value) { this.value = value; return this; } });
const next = error => { throw error; };
describe('Mandatory selection and removal controllers', () => {
  afterEach(() => mock.restoreAll());
  it('adds a mandatory course with no slots while preserving the selected term', async () => {
    const req = setup(), res = response();
    const date = new Date();
    mock.method(StudentSchedule, 'findOne', () => query({ _id: did, term: 'term', courses: [], updatedAt: date }));
    mock.method(CourseOffering, 'find', () => query([{ _id: 'offering', course: cid, term: 'term' }]));
    const update = mock.method(StudentSchedule, 'updateOne', async (filter, change) => {
      assert.equal(filter.status, 'draft');
      assert.equal(filter.updatedAt, date);
      assert.deepEqual(change.$set.courses[0], { course: cid, offering: 'offering', slots: [], reservedSlots: [] });
      return { modifiedCount: 1 };
    });
    await selectMandatoryCourses(req, res, next);
    assert.equal(res.code, 200);
    assert.equal(update.mock.callCount(), 1);
  });
  it('does not write when another editor has changed the draft', async () => {
    const req = setup(), res = response();
    mock.method(StudentSchedule, 'findOne', () => query({ _id: did, term: 'term', courses: [], updatedAt: new Date() }));
    mock.method(CourseOffering, 'find', () => query([{ _id: 'offering', course: cid }]));
    mock.method(StudentSchedule, 'updateOne', async () => ({ modifiedCount: 0 }));
    await selectMandatoryCourses(req, res, next);
    assert.equal(res.code, 409);
    assert.match(res.value.message, /changed/);
  });
  it('rejects another advisors student', async () => {
    const req = setup(), res = response(); req.user._id = 'other';
    await getMandatorySelection(req, res, next);
    assert.equal(res.code, 403);
  });
  it('creates a pending reasoned request without changing the schedule', async () => {
    const req = setup(), res = response();
    mock.method(MandatoryCourseRemoval, 'findOne', async () => null);
    mock.method(MandatoryCourseRemoval, 'create', async data => {
      assert.equal(data.reason, req.body.reason);
      assert.equal(data.requestedBy, req.user._id);
      assert.equal(data.status, 'pending');
      return { _id: 'request' };
    });
    const update = mock.method(StudentSchedule, 'updateOne', () => assert.fail('Must not alter a schedule'));
    await requestMandatoryRemoval(req, res, next);
    assert.equal(res.code, 201);
    assert.equal(update.mock.callCount(), 0);
  });
  it('rejects coordinators submitting removal requests', async () => {
    const req = setup(), res = response(); req.user.role = 'coordinator';
    await requestMandatoryRemoval(req, res, next);
    assert.equal(res.code, 403);
  });
  it('rejects a second pending request', async () => {
    const req = setup(), res = response();
    mock.method(MandatoryCourseRemoval, 'findOne', async () => ({ _id: 'existing' }));
    await requestMandatoryRemoval(req, res, next);
    assert.equal(res.code, 409);
  });
});
