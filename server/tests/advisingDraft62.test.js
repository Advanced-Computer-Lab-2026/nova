import { afterEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import AcademicTerm from '../src/models/AcademicTerm.js';
import StudentSchedule from '../src/models/StudentSchedule.js';
import User from '../src/models/User.js';
import { createAdvisingDraft } from '../src/controllers/advisingDraftController.js';
import requireAdvisorOrCoordinator from '../src/middleware/requireAdvisorOrCoordinator.js';

const studentId = '507f1f77bcf86cd799439011';
const term = { _id: '507f1f77bcf86cd799439012', academicYear: '2026/2027', season: 'winter' };
function response() {
  return { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
}

describe('Requirement 62 draft creation', () => {
  afterEach(() => mock.restoreAll());

  for (const role of ['advisor', 'coordinator']) {
    it(`allows an ${role} to create an empty draft without a preferences lookup`, async () => {
      const res = response();
      let authorized = false;
      requireAdvisorOrCoordinator({ user: { role, isInAdvisingSystem: true } }, res, () => { authorized = true; });
      assert.equal(authorized, true);
      mock.method(User, 'findOne', () => ({ select: async () => ({ _id: studentId }) }));
      mock.method(AcademicTerm, 'findOne', () => ({ sort: async () => term }));
      mock.method(StudentSchedule, 'findOne', async () => null);
      let saved;
      mock.method(StudentSchedule, 'create', async (data) => { saved = data; return { ...data, _id: 'draft-id' }; });
      await createAdvisingDraft({ params: { studentId } }, res, (error) => { throw error; });
      assert.equal(res.statusCode, 201);
      assert.equal(saved.status, 'draft');
      assert.deepEqual(saved.courses, []);
      assert.equal(saved.student, studentId);
      assert.equal(saved.term, term._id);
    });
  }

  it('does not overwrite an existing schedule', async () => {
    const res = response();
    mock.method(User, 'findOne', () => ({ select: async () => ({ _id: studentId }) }));
    mock.method(AcademicTerm, 'findOne', () => ({ sort: async () => term }));
    mock.method(StudentSchedule, 'findOne', async () => ({ status: 'processed' }));
    const create = mock.method(StudentSchedule, 'create', async () => { throw new Error('must not create'); });
    await createAdvisingDraft({ params: { studentId } }, res, (error) => { throw error; });
    assert.equal(res.statusCode, 409);
    assert.equal(create.mock.callCount(), 0);
  });

  it('rejects a student role', () => {
    const res = response();
    requireAdvisorOrCoordinator({ user: { role: 'advising_student' } }, res, () => assert.fail('not authorized'));
    assert.equal(res.statusCode, 403);
  });
});
