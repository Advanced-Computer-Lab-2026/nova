import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { validateMandatorySelection, validateRemovalReason } from '../../src/services/mandatorySelectionService.js';
import { calculateAllowance } from '../../src/services/advisingOverviewService.js';
import { optionalCourseBlockReason } from '../../src/services/eligibleCourseService.js';
import { buildMandatoryCourseCandidates } from '../../src/services/mandatoryCourseCandidates.js';
import MandatoryCourseRemoval from '../../src/models/MandatoryCourseRemoval.js';

const course = (id, hours = 6) => ({ _id: id, code: id, creditHours: hours, courseType: 'core' });
const base = { selected: ['A'], candidates: [course('A')], existing: [], allowance: 30 };
describe('Requirements 63 and 64', () => {
  it('requires outstanding mandatory courses first, then permits optional courses within remaining hours', () => {
    assert.match(optionalCourseBlockReason([{ course: course('MATH') }], 6, 3, true), /MATH/);
    assert.match(optionalCourseBlockReason([], 0, 3, true), /exceeds/);
    assert.match(optionalCourseBlockReason([], 2, 3, true), /exceeds/);
    assert.equal(optionalCourseBlockReason([], 3, 3, true), null);
  });
  it('counts existing courses and accepts the exact allowance', () => {
    assert.equal(validateMandatorySelection({ ...base, existing: [course('B', 24)] }).hours, 30);
  });
  it('rejects exceeding the allowance and probation limit', () => {
    assert.throws(() => validateMandatorySelection({ ...base, existing: [course('B', 25)] }), /above the 30/);
    const allowance = calculateAllowance({ student: { currentSemester: 5, gpa: 3.8 } }).allowedHours;
    assert.equal(allowance, 23);
    assert.throws(() => validateMandatorySelection({ ...base, existing: [course('B', 18)], allowance }), /above the 23/);
  });
  it('rejects duplicate, already selected, and non-mandatory courses', () => {
    assert.throws(() => validateMandatorySelection({ ...base, selected: ['A', 'A'] }), /different/);
    assert.throws(() => validateMandatorySelection({ ...base, existing: [course('A')] }), /already/);
    assert.throws(() => validateMandatorySelection({ ...base, selected: ['X'] }), /no longer mandatory/);
  });
  it('fails safely when allowance or course data is missing', () => {
    assert.throws(() => validateMandatorySelection({ ...base, allowance: null }), /unavailable/);
    assert.throws(() => validateMandatorySelection({ ...base, existing: [null] }), /credit hours/);
  });
  it('enforces bachelor-project course counts', () => {
    assert.throws(() => validateMandatorySelection({ ...base, existing: [course('B'), course('C')], bachelorProject: true }), /at most 2 core/);
  });
  it('requires a nonblank reason and trims it', () => {
    assert.equal(validateRemovalReason(' First makeup eligibility correction '), 'First makeup eligibility correction');
    for (const reason of ['', '  ', null, 'a'.repeat(1001)]) assert.throws(() => validateRemovalReason(reason), /reason/);
  });
  it('only approved removals should be supplied to candidate exclusions', () => {
    const records = [{ courses: [{ course: course('A'), status: 'failed' }] }];
    assert.equal(buildMandatoryCourseCandidates(records).length, 1);
    assert.equal(buildMandatoryCourseCandidates(records, new Set(['A'])).length, 0);
  });
  it('persists the reason with pending status and defines concurrency protection', async () => {
    const record = new MandatoryCourseRemoval({ student: '507f1f77bcf86cd799439011', course: '507f1f77bcf86cd799439012', reason: 'Makeup eligibility correction' });
    await record.validate();
    assert.equal(record.status, 'pending');
    assert.equal(record.reason, 'Makeup eligibility correction');
    assert.ok(MandatoryCourseRemoval.schema.indexes().some(([, options]) => options.unique && options.partialFilterExpression?.status === 'pending'));
  });
});
