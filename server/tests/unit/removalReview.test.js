import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { decideRemoval, parseDecision, parseReviewFilters } from '../../src/services/removalReviewService.js';
const id = '507f1f77bcf86cd799439011';
const pending = { _id: id, student: 'student', course: 'course' };
const body = { status: 'approved', responseNote: 'First makeup eligibility verified.' };

function fixture({ status = 'draft', reserved = ['seat'], changed = 1, request = pending, releaseFails = false } = {}) {
  const calls = { releases: 0, updates: 0, ended: false, rolledBack: false };
  const session = { async withTransaction(action) { try { await action(); } catch (error) { calls.rolledBack = true; throw error; } }, async endSession() { calls.ended = true; } };
  const dependencies = {
    startSession: async () => session,
    Request: { async findOneAndUpdate(filter, update, options) { assert.equal(filter.status, 'pending'); assert.equal(options.session, session); calls.decision = update.$set; return request; } },
    Schedule: {
      find(filter) {
        assert.deepEqual(filter.status.$in, ['draft', 'ready_for_student_review']);
        assert.equal(filter.student, pending.student);
        return { session: async () => [{ _id: 'schedule', status, updatedAt: new Date(), courses: [{ course: 'course', offering: 'offering', slots: ['seat'], reservedSlots: reserved }] }] };
      },
      async updateOne(filter, update, options) { calls.updates++; assert.equal(options.session, session); assert.equal(update.$set.status, 'draft'); assert.equal(update.$pull.courses.course, 'course'); return { modifiedCount: changed }; }
    },
    async release({ slotIds, session: usedSession }) { calls.releases++; assert.equal(usedSession, session); assert.deepEqual(slotIds, ['seat']); if (releaseFails) throw new Error('Seat release failed'); }
  };
  return { calls, dependencies };
}
describe('Requirements 65–69 removal review', () => {
  it('accepts combined filters and pagination', () => {
    assert.deepEqual(parseReviewFilters({ search: ' CSEN301 ', status: 'pending', advisor: id, from: '2026-11-01', to: '2026-11-30', page: '2' }), { search: 'CSEN301', status: 'pending', advisor: id, from: '2026-11-01', to: '2026-11-30', page: 2 });
  });
  it('rejects invalid dates, reversed ranges and injection-shaped input', () => {
    for (const query of [{ from: '2026-02-30' }, { from: '2026-11-30', to: '2026-11-01' }, { search: { $ne: '' } }, { status: 'anything' }, { advisor: 'bad' }, { page: '-1' }]) assert.throws(() => parseReviewFilters(query));
  });
  it('requires a valid decision and nonblank response', () => {
    for (const input of [{ status: 'approved', responseNote: ' ' }, { status: 'pending', responseNote: 'reason' }, { status: 'approved', responseNote: 'a'.repeat(1001) }]) assert.throws(() => parseDecision(input));
    assert.equal(parseDecision({ status: 'rejected', responseNote: ' No grounds ' }).responseNote, 'No grounds');
  });
  it('approves atomically and releases capacity', async () => {
    const { dependencies, calls } = fixture();
    const result = await decideRemoval({ id, actorId: 'coordinator', body }, dependencies);
    assert.equal(result.affectedSchedules, 1); assert.equal(calls.releases, 1); assert.equal(calls.ended, true); assert.equal(calls.decision.reviewedBy, 'coordinator');
  });
  it('returns an affected review-ready schedule to draft', async () => {
    const { dependencies, calls } = fixture({ status: 'ready_for_student_review' });
    await decideRemoval({ id, actorId: 'coordinator', body }, dependencies);
    assert.equal(calls.updates, 1);
  });
  it('rejects without changing schedules or capacity', async () => {
    const { dependencies, calls } = fixture();
    const result = await decideRemoval({ id, actorId: 'coordinator', body: { ...body, status: 'rejected' } }, dependencies);
    assert.equal(result.affectedSchedules, 0); assert.equal(calls.updates, 0); assert.equal(calls.releases, 0);
  });
  it('does not repeat an already decided request', async () => {
    const { dependencies, calls } = fixture({ request: null });
    await assert.rejects(decideRemoval({ id, actorId: 'coordinator', body }, dependencies), /already decided/);
    assert.equal(calls.releases, 0); assert.equal(calls.rolledBack, true);
  });
  it('rolls back if schedule changes, reservations are invalid, or release fails', async () => {
    for (const options of [{ changed: 0 }, { reserved: [] }, { releaseFails: true }]) {
      const { dependencies, calls } = fixture(options);
      await assert.rejects(decideRemoval({ id, actorId: 'coordinator', body }, dependencies));
      assert.equal(calls.rolledBack, true); assert.equal(calls.ended, true);
    }
  });
  it('allows approval when no unprocessed schedule contains the course', async () => {
    const { dependencies, calls } = fixture();
    dependencies.Schedule.find = () => ({ session: async () => [] });
    const result = await decideRemoval({ id, actorId: 'coordinator', body }, dependencies);
    assert.equal(result.affectedSchedules, 0); assert.equal(calls.releases, 0);
  });
});
