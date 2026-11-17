import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { calculateCreditHourAllowance } from '../../src/services/advisingOverviewService.js';
import { calculateScheduleCreditHours, getActivatedExtraHours } from '../../src/services/scheduleCreditHoursService.js';
import ExtraHoursRequest from '../../src/models/ExtraHoursRequest.js';

describe('Requirement 73: schedule credit-hour summary', () => {
  it('uses the workbook semester allowances and probation rounding', () => {
    assert.equal(calculateCreditHourAllowance(3, false).allowedHours, 34);
    assert.equal(calculateCreditHourAllowance(4, true).allowedHours, 26);
    assert.equal(calculateCreditHourAllowance(5, false).allowedHours, 30);
    assert.equal(calculateCreditHourAllowance(6, true).allowedHours, 23);
    assert.equal(calculateCreditHourAllowance(7, false).allowedHours, 28);
    assert.equal(calculateCreditHourAllowance(8, false).allowedHours, 24);
    assert.equal(calculateCreditHourAllowance(10, false).allowedHours, 24);
    assert.equal(calculateCreditHourAllowance(5, true).canReceiveIncrease, false);
  });

  it('counts courses once regardless of their assigned slot count and calculates remaining hours', () => {
    const result = calculateScheduleCreditHours({
      courses: [{ creditHours: 3, slots: ['lecture', 'lab', 'tutorial'] }, { creditHours: 6, slots: ['lecture'] }],
      student: { student: { currentSemester: 5, gpa: 2.1 } },
      extra: 3
    });
    assert.deepEqual(result, { selected: 9, allowed: 30, approvedExtra: 3, limit: 33, remaining: 24 });
  });

  it('applies the probation allowance and safely reports missing semester data', () => {
    const probation = calculateScheduleCreditHours({ courses: [{ creditHours: 3 }], student: { student: { currentSemester: 5, gpa: 3.7 } }, extra: 3 });
    assert.equal(probation.allowed, 23);
    assert.equal(probation.approvedExtra, 0);
    assert.equal(probation.remaining, 20);
    assert.equal(calculateScheduleCreditHours({ courses: [], student: { student: {} } }).remaining, null);
  });

  it('reports no-extra and over-allowance totals without inventing a cap', () => {
    const noExtra = calculateScheduleCreditHours({ courses: [{ creditHours: 6 }], student: { student: { currentSemester: 5, gpa: 2 } } });
    assert.deepEqual(noExtra, { selected: 6, allowed: 30, approvedExtra: 0, limit: 30, remaining: 24 });
    const overage = calculateScheduleCreditHours({ courses: [{ creditHours: 33 }], student: { student: { currentSemester: 5, gpa: 2 } } });
    assert.equal(overage.remaining, -3);
  });

  it('includes only paid or confirmed deferred settlements, excluding pending and unsettled requests', async (t) => {
    let filter;
    const requests = [
      { active: true, decision: 'pending', settlementStatus: 'not_available', requestedHours: 2 },
      { active: true, decision: 'approved', settlementStatus: 'awaiting_payment_choice', requestedHours: 3 },
      { active: true, decision: 'approved', settlementStatus: 'paid', requestedHours: 3 },
      { active: true, decision: 'approved', settlementStatus: 'deferred_to_next_installment', requestedHours: 2 },
      { active: true, decision: 'approved', settlementStatus: 'refunded', requestedHours: 4 },
      { active: false, decision: 'approved', settlementStatus: 'paid', requestedHours: 5 },
      { active: true, decision: 'rejected', settlementStatus: 'paid', requestedHours: 7 }
    ];
    t.mock.method(ExtraHoursRequest, 'find', (query) => {
      filter = query;
      return { select: () => ({ lean: async () => requests.filter((request) =>
        request.active === query.active
        && request.decision === query.decision
        && query.settlementStatus.$in.includes(request.settlementStatus)
      ) }) };
    });
    const result = await getActivatedExtraHours('507f1f77bcf86cd799439011', '507f1f77bcf86cd799439012');
    assert.equal(result, 5);
    assert.equal(filter.decision, 'approved');
    assert.equal(filter.active, true);
    assert.deepEqual(filter.settlementStatus.$in, ['paid', 'deferred_to_next_installment']);
    assert.ok(ExtraHoursRequest.schema.indexes().some(([, options]) => options.unique && options.partialFilterExpression?.active === true));
  });
});
