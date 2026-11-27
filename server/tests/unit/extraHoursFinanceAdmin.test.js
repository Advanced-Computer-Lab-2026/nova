import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { afterEach, describe, it, mock } from 'node:test';
import CourseOffering from '../../src/models/CourseOffering.js';
import ExtraHoursFinancialRecord from '../../src/models/ExtraHoursFinancialRecord.js';
import ExtraHoursRequest from '../../src/models/ExtraHoursRequest.js';
import Notification from '../../src/models/Notification.js';
import StudentSchedule from '../../src/models/StudentSchedule.js';
import User from '../../src/models/User.js';
import WalletTransaction from '../../src/models/WalletTransaction.js';
import {
  exportFinancialRecords, financialRecordsToCsv, findReversalEligibility, getFinancialRecordDetails, requestFinancialReversal, reverseFinancialRecord
} from '../../src/services/extraHoursFinanceAdminService.js';

const id = () => new mongoose.Types.ObjectId();
// A query that can be chained (.select().session().lean() ...) and awaited, resolving to `value`.
const query = (value) => {
  const chain = { select: () => chain, session: () => chain, sort: () => chain, populate: () => chain, lean: async () => value, then: (ok, fail) => Promise.resolve(value).then(ok, fail) };
  return chain;
};

const coordinator = { _id: id(), fullName: 'Hany Mostafa', role: 'coordinator' };
const courseA = id();
const otherCourse = id();
const slotId = id();

// Replaces every database call. `calls` records what the service tried to write.
function mockDatabase({ recordStatus = 'paid', requestStatus, scheduleStatus = 'draft', walletBalance = 500, recordUpdated = true } = {}) {
  const studentId = id();
  const request = {
    _id: id(), student: studentId, term: id(), active: true, decision: 'approved',
    settlementStatus: requestStatus ?? (recordStatus === 'outstanding' ? 'deferred_to_next_installment' : 'paid'),
    items: [{ course: courseA, code: 'CSEN401', name: 'Computer Graphics', creditHours: 3, repeated: false, pricePerHour: 800, subtotal: 2400 }],
    requestedHours: 3, totalCost: 2400, currency: 'EGP', history: []
  };
  const state = {
    record: {
      _id: id(), request, student: { _id: studentId, fullName: 'Ziad Amer', email: 'z@student.guc.edu.eg' }, studentNumber: '61-1001',
      term: { academicYear: '2026/2027', season: 'winter' }, amount: 2400, currency: 'EGP',
      settlementOption: recordStatus === 'outstanding' ? 'next_installment' : 'pay_now', method: recordStatus === 'outstanding' ? undefined : 'wallet',
      status: recordStatus, transactionReference: recordStatus === 'paid' ? 'TXN-20261118-AAAA1111' : undefined,
      deferredChargeReference: recordStatus === 'outstanding' ? 'DEF-20261118-BBBB2222' : undefined,
      installment: recordStatus === 'outstanding' ? { label: 'Spring 2027 installment', dueDate: new Date('2027-02-01') } : undefined,
      recordDate: new Date('2026-11-18T10:00:00Z')
    }
  };
  const schedule = {
    _id: id(), status: scheduleStatus,
    courses: [{ course: courseA, offering: id(), slots: [slotId], reservedSlots: [slotId] }, { course: otherCourse, offering: id(), slots: [], reservedSlots: [] }]
  };
  const calls = { recordUpdate: null, wallet: null, requestUpdate: null, schedulePull: null, released: [], reversal: null, notifications: [] };

  mock.method(mongoose, 'startSession', async () => ({ withTransaction: async (work) => work(), endSession: async () => {} }));
  mock.method(ExtraHoursFinancialRecord, 'findById', () => query(state.record));
  mock.method(ExtraHoursFinancialRecord, 'find', () => query([]));
  mock.method(ExtraHoursFinancialRecord, 'findOneAndUpdate', (filter, update) => {
    calls.recordUpdate = { filter, update };
    if (!recordUpdated) return query(null);
    state.record = { ...state.record, ...update.$set };
    return query(state.record);
  });
  mock.method(ExtraHoursFinancialRecord, 'updateOne', async (filter, update) => {
    calls.reversal = update.$set.reversal;
    state.record = { ...state.record, reversal: update.$set.reversal };
  });
  mock.method(ExtraHoursRequest, 'findById', () => query(request));
  mock.method(ExtraHoursRequest, 'findOneAndUpdate', async (filter, update) => { calls.requestUpdate = { filter, update }; return { ...request, ...update.$set }; });
  mock.method(StudentSchedule, 'findOne', () => query(schedule));
  mock.method(StudentSchedule, 'findOneAndUpdate', async (filter, update) => { calls.schedulePull = { filter, update }; return schedule; });
  mock.method(CourseOffering, 'findOneAndUpdate', async (filter) => { calls.released.push(filter._id); return {}; });
  mock.method(User, 'updateOne', async () => ({}));
  mock.method(User, 'findById', () => query({ _id: studentId, fullName: 'Ziad Amer', role: 'advising_student' }));
  mock.method(User, 'find', () => query([{ _id: coordinator._id }]));
  mock.method(Notification, 'create', async (entry) => { calls.notifications.push(entry); return entry; });
  mock.method(WalletTransaction, 'findOne', () => query({ balanceAfter: walletBalance }));
  mock.method(WalletTransaction, 'create', async ([entry]) => { calls.wallet = entry; return [{ _id: id(), ...entry }]; });
  return { state, calls, request, schedule };
}

describe('Req 101 view an extra-hours financial record', () => {
  afterEach(() => mock.restoreAll());

  it('notifies coordinators at request time without changing the charge or wallet', async () => {
    const { state, calls } = mockDatabase();
    const owner = state.record.student;
    mock.method(ExtraHoursFinancialRecord, 'findOne', filter => {
      assert.equal(filter.student, owner._id);
      return query(state.record);
    });
    mock.method(Notification, 'insertMany', async entries => calls.notifications.push(...entries));
    await requestFinancialReversal(String(state.record._id), owner, 'Duplicate charge');
    assert.equal(state.record.status, 'paid');
    assert.equal(state.record.reversalRequest.reason, 'Duplicate charge');
    assert.equal(calls.wallet, null);
    assert.equal(calls.notifications[0].type, 'financial_reversal_pending');
    assert.equal(calls.notifications[0].recipient, coordinator._id);
  });

  it('returns the record, the requested courses with prices, and whether it can be refunded', async () => {
    const { state } = mockDatabase();
    const details = await getFinancialRecordDetails(String(state.record._id));
    assert.equal(details.record.student.studentId, '61-1001');
    assert.equal(details.record.transactionReference, 'TXN-20261118-AAAA1111');
    assert.deepEqual(details.request.items.map((item) => [item.code, item.subtotal]), [['CSEN401', 2400]]);
    assert.equal(details.request.hoursActive, true);
    assert.deepEqual(details.reversal, { allowed: true, action: 'refund', reason: null, scheduleStatus: 'draft', coursesToRemove: ['CSEN401'] });
  });

  it('refuses an invalid record ID', async () => {
    await assert.rejects(getFinancialRecordDetails('not-an-id'), { statusCode: 400 });
  });

  it('displays approved hours as active while payment is pending', async () => {
    const { state } = mockDatabase({ recordStatus: 'pending', requestStatus: 'awaiting_payment_choice' });
    const details = await getFinancialRecordDetails(String(state.record._id));
    assert.equal(details.request.hoursActive, true);
  });
});

describe('Req 102 refund a paid charge or cancel a deferred charge', () => {
  afterEach(() => mock.restoreAll());

  it('refunds a paid charge to the wallet, revokes the hours and removes the course from the draft', async () => {
    const { state, calls } = mockDatabase({ walletBalance: 500 });
    const details = await reverseFinancialRecord(String(state.record._id), coordinator, { reason: '  Student dropped the course  ' });
    assert.deepEqual(calls.recordUpdate.filter.status, 'paid');
    assert.equal(calls.recordUpdate.update.$set.status, 'refunded');
    assert.equal(calls.wallet.type, 'credit');
    assert.equal(calls.wallet.amount, 2400);
    assert.equal(calls.wallet.balanceAfter, 2900);
    assert.equal(calls.requestUpdate.update.$set.active, false);
    assert.equal(calls.requestUpdate.update.$set.settlementStatus, 'refunded');
    assert.equal(calls.requestUpdate.update.$push.history.action, 'refunded');
    assert.match(calls.requestUpdate.update.$push.history.note, /Student dropped the course/);
    assert.deepEqual(calls.schedulePull.update.$pull.courses.course.$in.map(String), [String(courseA)]);
    assert.equal(calls.released.length, 1);
    assert.equal(calls.reversal.reason, 'Student dropped the course');
    assert.equal(calls.reversal.byName, 'Hany Mostafa');
    assert.deepEqual(calls.reversal.removedCourses, ['CSEN401']);
    assert.equal(details.record.status, 'refunded');
    assert.ok(!calls.notifications.some(({ type }) => type === 'financial_reversal_pending'));
    assert.ok(calls.notifications.some(({ recipient, type }) => String(recipient) === String(state.record.student._id) && type === 'refund'));
  });

  it('cancels an outstanding deferred charge without crediting the wallet', async () => {
    const { state, calls } = mockDatabase({ recordStatus: 'outstanding' });
    await reverseFinancialRecord(String(state.record._id), coordinator, { reason: 'Request cancelled' });
    assert.equal(calls.recordUpdate.update.$set.status, 'charge_cancelled');
    assert.equal(calls.wallet, null);
    assert.equal(calls.requestUpdate.filter.settlementStatus, 'deferred_to_next_installment');
    assert.equal(calls.requestUpdate.update.$set.settlementStatus, 'cancelled');
    assert.equal(calls.requestUpdate.update.$push.history.action, 'deferred_charge_cancelled');
    assert.ok(!calls.notifications.some(({ type }) => type === 'financial_reversal_pending'));
    assert.ok(calls.notifications.some(({ type }) => type === 'deferred_charge_cancelled'));
  });

  it('never refunds the same payment twice', async () => {
    const { state, calls } = mockDatabase({ recordStatus: 'refunded' });
    await assert.rejects(reverseFinancialRecord(String(state.record._id), coordinator, { reason: 'Again' }), { statusCode: 409, message: /already refunded/ });
    assert.equal(calls.wallet, null);
  });

  it('stops a second refund that started at the same moment', async () => {
    const { state, calls } = mockDatabase({ recordUpdated: false });
    await assert.rejects(reverseFinancialRecord(String(state.record._id), coordinator, { reason: 'Twice' }), { statusCode: 409, message: /already refunded/ });
    assert.equal(calls.wallet, null);
    assert.equal(calls.requestUpdate, null);
  });

  it('is blocked while the student\'s schedule is processed', async () => {
    const { state, calls } = mockDatabase({ scheduleStatus: 'processed' });
    await assert.rejects(reverseFinancialRecord(String(state.record._id), coordinator, { reason: 'Dropped' }), { statusCode: 409, message: /Reopen it first/ });
    assert.equal(calls.recordUpdate, null);
  });

  it('also removes the course from a review-ready schedule', async () => {
    const { state, calls } = mockDatabase({ scheduleStatus: 'ready_for_student_review' });
    await reverseFinancialRecord(String(state.record._id), coordinator, { reason: 'Dropped' });
    assert.deepEqual(calls.reversal.removedCourses, ['CSEN401']);
  });

  it('requires a reason', async () => {
    const { state } = mockDatabase();
    for (const reason of [undefined, '', '   ']) {
      await assert.rejects(reverseFinancialRecord(String(state.record._id), coordinator, { reason }), { statusCode: 400 });
    }
    await assert.rejects(reverseFinancialRecord(String(state.record._id), coordinator, { reason: 'a'.repeat(501) }), { statusCode: 400 });
  });

  it('only allows paid or outstanding charges of an active request', async () => {
    assert.equal((await findReversalEligibility({ status: 'failed' })).allowed, false);
    assert.equal((await findReversalEligibility({ status: 'charge_cancelled' })).allowed, false);
    mockDatabase({ requestStatus: 'refunded' });
    assert.match((await findReversalEligibility({ status: 'paid', request: id() })).reason, /no longer active/);
  });
});

describe('Req 127 export filtered financial records', () => {
  afterEach(() => mock.restoreAll());

  it('writes one row per record with readable labels and the refund details', () => {
    const csv = financialRecordsToCsv([{
      studentNumber: '61-1001', student: { fullName: 'Ziad Amer' }, requestId: 'abc123', term: 'Winter 2026/2027', requestedHours: 3,
      amount: 2400, settlementOption: 'pay_now', method: 'wallet', status: 'refunded', transactionReference: 'TXN-20261118-AAAA1111',
      date: new Date('2026-11-18T10:00:00Z'), reversal: { at: new Date('2026-11-19T08:30:00Z'), reason: 'Dropped, before term' }
    }]);
    const lines = csv.replace('﻿', '').trim().split('\r\n');
    assert.equal(lines.length, 2);
    assert.match(lines[0], /^"Student ID","Student name","Request ID"/);
    assert.equal(lines[1], '"61-1001","Ziad Amer","abc123","Winter 2026/2027","3","2400","Pay now","Wallet","Refunded","TXN-20261118-AAAA1111","","","18 Nov 2026, 12:00","19 Nov 2026, 10:30","Dropped, before term"');
  });

  it('exports every record matching the search and filters', async () => {
    let usedFilter;
    mock.method(ExtraHoursFinancialRecord, 'find', (filter) => { usedFilter = filter; return query([]); });
    const csv = await exportFinancialRecords({ status: 'refunded', settlementOption: 'pay_now', search: '61-1001' });
    assert.equal(usedFilter.status, 'refunded');
    assert.equal(usedFilter.settlementOption, 'pay_now');
    assert.ok(usedFilter.$or.some((condition) => condition.studentNumber === '61-1001'));
    assert.equal(csv.replace('﻿', '').trim().split('\r\n').length, 1);
  });

  it('rejects an unknown status filter', async () => {
    await assert.rejects(exportFinancialRecords({ status: 'stolen' }), { statusCode: 400 });
  });
});
