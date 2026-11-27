import crypto from 'node:crypto';
import mongoose from 'mongoose';
import AcademicTerm from '../models/AcademicTerm.js';
import ExtraHoursFinancialRecord, { RECORD_OPTIONS, RECORD_STATUSES } from '../models/ExtraHoursFinancialRecord.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import User from '../models/User.js';
import WalletTransaction from '../models/WalletTransaction.js';
import { notifyStudentEvent } from './notificationService.js';
import {
  cancelCheckoutSession, createCheckoutSession, GatewayError, onGatewaySessionCompleted, retrieveSession
} from './sandboxGatewayService.js';

export class PaymentError extends Error {
  constructor(statusCode, message) { super(message); this.statusCode = statusCode; }
}

// Req 90: an approved request can be settled while it awaits a payment choice. A failed or
// cancelled gateway payment leaves it settleable, so the student can retry (Req 93) or choose
// another option. Paid, deferred and refunded requests are final.
export const SETTLEABLE_STATUSES = ['awaiting_payment_choice', 'failed', 'cancelled'];
const UNIVERSITY_TIMEZONE = process.env.UNIVERSITY_TIMEZONE || 'Africa/Cairo';

const capitalize = value => (value ? value.charAt(0).toUpperCase() + value.slice(1) : '');
export const termLabel = term => (term ? `${capitalize(term.season)} ${term.academicYear}` : 'Unknown term');

export function newReference(prefix, now = new Date()) {
  // The date part follows the university's calendar day, not UTC.
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: UNIVERSITY_TIMEZONE }).format(now).replaceAll('-', '');
  return `${prefix}-${day}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
}

function assertId(value, label) {
  if (typeof value !== 'string' || !mongoose.isValidObjectId(value)) throw new PaymentError(400, `Invalid ${label}.`);
}

// Req 92: the next university installment is the one billed with the academic term that starts
// after the request's term. If that term is not created yet, the installment is due two weeks after
// the request's term ends.
export async function nextInstallmentFor(term) {
  const next = await AcademicTerm.findOne({ startDate: { $gt: term.startDate } }).sort({ startDate: 1 }).lean();
  if (next) return { label: `${termLabel(next)} installment`, dueDate: next.startDate };
  const dueDate = new Date(term.endDate);
  dueDate.setUTCDate(dueDate.getUTCDate() + 14);
  return { label: `first installment after ${termLabel(term)}`, dueDate };
}

async function walletBalance(studentId, session) {
  const latest = await WalletTransaction.findOne({ student: studentId }).sort({ createdAt: -1, _id: -1 }).session(session ?? null).lean();
  return latest?.balanceAfter ?? 0;
}

async function findOwnApprovedRequest(requestId, user, session) {
  assertId(requestId, 'extra-hours request ID');
  const request = await ExtraHoursRequest.findOne({ _id: requestId, student: user._id }).populate('term').session(session ?? null).lean();
  if (!request) throw new PaymentError(404, 'Extra-hours request not found.');
  if (request.decision !== 'approved' || !request.active) throw new PaymentError(409, 'Only a Coordinator-approved request can be settled.');
  return request;
}

function assertSettleable(request) {
  if (request.settlementStatus === 'paid') throw new PaymentError(409, 'This request is already paid.');
  if (request.settlementStatus === 'deferred_to_next_installment') throw new PaymentError(409, 'This request was already added to your next installment.');
  if (!SETTLEABLE_STATUSES.includes(request.settlementStatus)) throw new PaymentError(409, 'This request cannot be settled.');
}

// Moves the request to its new settlement state only if nobody settled it in the meantime.
async function setRequestSettlement(request, { option, status, action, actor, note }, session) {
  const updated = await ExtraHoursRequest.findOneAndUpdate(
    { _id: request._id, decision: 'approved', active: true, settlementStatus: { $in: SETTLEABLE_STATUSES } },
    {
      $set: {
        settlementOption: option,
        settlementStatus: status,
        // Hours activate only after successful payment or confirmed deferral.
        active: ['paid', 'deferred_to_next_installment'].includes(status) ? true : request.active
      },
      $push: { history: { action, actor, note, occurredAt: new Date(), decision: 'approved', settlementStatus: status } }
    },
    { returnDocument: 'after', runValidators: true, session }
  );
  if (!updated) throw new PaymentError(409, 'This request was settled in the meantime. Refresh the page.');
  return updated;
}

async function withTransaction(work) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => { result = await work(session); });
    return result;
  } catch (error) {
    if (error.code === 11000) throw new PaymentError(409, 'This request was settled in the meantime. Refresh the page.');
    throw error;
  } finally {
    await session.endSession();
  }
}

async function notifyPayment(record, event = 'payment') {
  try {
    await notifyStudentEvent({ studentId: record.student, event, relatedEntity: { model: 'ExtraHoursFinancialRecord', id: record._id } });
  } catch (error) {
    console.error('Financial notification failed:', error.message);
  }
}

// Brings a pending gateway attempt up to date with the gateway (webhook and return-page path).
// Safe to call any number of times.
export async function syncGatewayRecord(sessionId) {
  const record = await ExtraHoursFinancialRecord.findOne({ gatewaySessionId: sessionId }).lean();
  if (!record || record.status !== 'pending') return record;
  const gateway = await retrieveSession(sessionId);
  if (gateway.status === 'open') return record;
  const now = new Date();

  if (gateway.status === 'succeeded') {
    const paid = await withTransaction(async session => {
      const updated = await ExtraHoursFinancialRecord.findOneAndUpdate(
        { _id: record._id, status: 'pending' },
        { $set: { status: 'paid', transactionReference: newReference('TXN', now), gatewayTransactionId: gateway.gatewayTransactionId, cardBrand: gateway.cardBrand, paidAt: now, recordDate: now } },
        { returnDocument: 'after', session }
      );
      if (!updated) return null;
      // Req 91: the approved hours and courses are applied only now, after a successful payment.
      await setRequestSettlement({ _id: record.request }, {
        option: 'pay_now', status: 'paid', action: 'paid', actor: record.student,
        note: `Paid by card through the payment gateway. Transaction ${updated.transactionReference}.`
      }, session);
      return updated;
    });
    if (paid) await notifyPayment(paid);
    return ExtraHoursFinancialRecord.findById(record._id).lean();
  }

  const failed = gateway.status === 'failed';
  const updated = await withTransaction(async session => {
    const changed = await ExtraHoursFinancialRecord.findOneAndUpdate(
      { _id: record._id, status: 'pending' },
      { $set: failed
        ? { status: 'failed', failedAt: now, recordDate: now, cardBrand: gateway.cardBrand, gatewayMessage: gateway.failureMessage }
        : { status: 'cancelled', cancelledAt: now, recordDate: now, gatewayMessage: gateway.status === 'expired' ? 'The checkout session expired.' : 'The payment was cancelled on the gateway page.' } },
      { returnDocument: 'after', session }
    );
    if (!changed) return null;
    await setRequestSettlement({ _id: record.request }, {
      option: 'pay_now', status: failed ? 'failed' : 'cancelled', action: failed ? 'payment_failed' : 'payment_cancelled', actor: record.student,
      note: changed.gatewayMessage
    }, session).catch(error => {
      // Another settlement already won; the attempt is still recorded as failed or cancelled.
      if (!(error instanceof PaymentError)) throw error;
    });
    return changed;
  });
  if (updated) await notifyPayment(updated);
  return ExtraHoursFinancialRecord.findById(record._id).lean();
}

onGatewaySessionCompleted(syncGatewayRecord);

// Before another settlement starts, any open checkout of the same request is closed so it can
// never be paid twice. If the student already paid on that checkout, the payment is applied
// and the new settlement is refused.
async function closeOpenGatewayAttempts(requestId) {
  const pending = await ExtraHoursFinancialRecord.find({ request: requestId, status: 'pending' }).lean();
  for (const record of pending) {
    const gateway = await cancelCheckoutSession(record.gatewaySessionId, { notify: false });
    if (gateway.status === 'succeeded') {
      await syncGatewayRecord(record.gatewaySessionId);
      throw new PaymentError(409, 'Your earlier card payment for this request succeeded, so it is already paid.');
    }
    const now = new Date();
    await ExtraHoursFinancialRecord.updateOne(
      { _id: record._id, status: 'pending' },
      { $set: gateway.status === 'failed'
        ? { status: 'failed', failedAt: now, recordDate: now, gatewayMessage: gateway.failureMessage }
        : { status: 'cancelled', cancelledAt: now, recordDate: now, gatewayMessage: 'Replaced by a new settlement attempt.' } }
    );
  }
}

async function assertNoCheckoutInProgress(requestId, session) {
  const inProgress = await ExtraHoursFinancialRecord.exists({ request: requestId, status: 'pending' }).session(session);
  if (inProgress) throw new PaymentError(409, 'A card payment for this request is in progress. Finish or cancel it on the gateway page first.');
}

async function syncPendingForRequest(requestId) {
  const pending = await ExtraHoursFinancialRecord.find({ request: requestId, status: 'pending' }).select('gatewaySessionId').lean();
  for (const record of pending) await syncGatewayRecord(record.gatewaySessionId);
}

// Req 90: everything the student needs to choose between paying now and the next installment.
export async function getSettlementOptions(requestId, user) {
  assertId(requestId, 'extra-hours request ID');
  await syncPendingForRequest(requestId);
  const request = await findOwnApprovedRequest(requestId, user);
  const [balance, installment, attempts] = await Promise.all([
    walletBalance(user._id),
    nextInstallmentFor(request.term),
    ExtraHoursFinancialRecord.find({ request: request._id }).sort({ createdAt: -1, _id: -1 }).lean()
  ]);
  const settleable = SETTLEABLE_STATUSES.includes(request.settlementStatus);
  return {
    requestId: String(request._id),
    amount: request.totalCost,
    currency: request.currency,
    requestedHours: request.requestedHours,
    term: termLabel(request.term),
    settlementOption: request.settlementOption,
    settlementStatus: request.settlementStatus,
    settleable,
    canRetryGateway: settleable && ['failed', 'cancelled'].includes(request.settlementStatus),
    wallet: { balance, sufficient: balance >= request.totalCost },
    nextInstallment: installment,
    records: attempts.map(formatRecord)
  };
}

// Req 91: pay now from the wallet. The balance check, debit, record and activation are one
// transaction, and the student's user document is touched so two payments cannot spend the
// same balance at the same time.
export async function payWithWallet(requestId, user) {
  const request = await findOwnApprovedRequest(requestId, user);
  assertSettleable(request);
  await closeOpenGatewayAttempts(request._id);
  const record = await withTransaction(async session => {
    await User.updateOne({ _id: user._id }, { $currentDate: { updatedAt: true } }, { session, timestamps: false });
    const current = await findOwnApprovedRequest(requestId, user, session);
    assertSettleable(current);
    await assertNoCheckoutInProgress(current._id, session);
    const balance = await walletBalance(user._id, session);
    if (balance < current.totalCost) {
      throw new PaymentError(409, `Your wallet balance (${balance} EGP) is less than the amount due (${current.totalCost} EGP). Pay by card or add the amount to your next installment.`);
    }
    const now = new Date();
    const reference = newReference('TXN', now);
    const [created] = await ExtraHoursFinancialRecord.create([{
      request: current._id, student: user._id, studentNumber: current.studentNumber, term: current.term._id,
      amount: current.totalCost, settlementOption: 'pay_now', method: 'wallet', status: 'paid',
      transactionReference: reference, paidAt: now, recordDate: now
    }], { session });
    const [debit] = await WalletTransaction.create([{
      student: user._id, type: 'debit', amount: current.totalCost, balanceAfter: balance - current.totalCost,
      description: `Extra-hours payment ${reference}`,
      relatedEntity: { model: 'ExtraHoursFinancialRecord', id: created._id }
    }], { session });
    created.walletTransaction = debit._id;
    await created.save({ session });
    await setRequestSettlement(current, {
      option: 'pay_now', status: 'paid', action: 'paid', actor: user._id, note: `Paid from wallet. Transaction ${reference}.`
    }, session);
    return created.toObject();
  });
  await notifyPayment(record);
  return formatRecord(record);
}

// Reqs 91 and 93: pay now (or retry) through the sandbox payment gateway. Each attempt is a new
// record; the request stays settleable until the gateway reports success.
export async function startGatewayPayment(requestId, user) {
  const request = await findOwnApprovedRequest(requestId, user);
  assertSettleable(request);
  await closeOpenGatewayAttempts(request._id);
  const attempt = await ExtraHoursFinancialRecord.countDocuments({ request: request._id, method: 'gateway' }) + 1;
  const record = new ExtraHoursFinancialRecord({
    request: request._id, student: user._id, studentNumber: request.studentNumber, term: request.term._id,
    amount: request.totalCost, settlementOption: 'pay_now', method: 'gateway', status: 'pending', attempt, recordDate: new Date()
  });
  let checkout;
  try {
    checkout = await createCheckoutSession({
      amount: request.totalCost, currency: request.currency,
      description: `Nova extra credit hours: ${request.requestedHours} hours, ${termLabel(request.term)} (${request.studentNumber})`,
      merchantReference: String(record._id),
      returnUrl: `/?extraHoursPayment=${encodeURIComponent(String(record._id))}`
    });
  } catch (error) {
    if (error instanceof GatewayError) throw new PaymentError(502, 'The payment gateway is unavailable. Try again later.');
    throw error;
  }
  record.gatewaySessionId = checkout.sessionId;
  try {
    await record.save();
  } catch (error) {
    await cancelCheckoutSession(checkout.sessionId, { notify: false });
    if (error.code === 11000) throw new PaymentError(409, 'A card payment for this request is already in progress. Refresh the page.');
    throw error;
  }
  // Writing the request makes a concurrent wallet payment or deferral conflict with this attempt,
  // so the same request can never be settled twice.
  const stillOpen = await ExtraHoursRequest.updateOne(
    { _id: request._id, decision: 'approved', active: true, settlementStatus: { $in: SETTLEABLE_STATUSES } },
    { $currentDate: { updatedAt: true } }
  );
  if (!stillOpen.modifiedCount) {
    await cancelCheckoutSession(checkout.sessionId, { notify: false });
    await ExtraHoursFinancialRecord.updateOne({ _id: record._id, status: 'pending' }, { $set: { status: 'cancelled', cancelledAt: new Date(), recordDate: new Date(), gatewayMessage: 'The request was settled before this payment started.' } });
    throw new PaymentError(409, 'This request was settled in the meantime. Refresh the page.');
  }
  return { record: formatRecord(record.toObject()), checkoutPath: checkout.checkoutPath, expiresAt: checkout.expiresAt };
}

// Req 92: confirm that the amount is added to the next university installment. This creates an
// outstanding deferred charge without any wallet or gateway
// charge.
export async function deferToNextInstallment(requestId, user, { confirm } = {}) {
  if (confirm !== true) throw new PaymentError(400, 'Confirm that the amount will be added to your next university installment.');
  const request = await findOwnApprovedRequest(requestId, user);
  assertSettleable(request);
  await closeOpenGatewayAttempts(request._id);
  const installment = await nextInstallmentFor(request.term);
  const record = await withTransaction(async session => {
    const current = await findOwnApprovedRequest(requestId, user, session);
    assertSettleable(current);
    await assertNoCheckoutInProgress(current._id, session);
    const now = new Date();
    const reference = newReference('DEF', now);
    const [created] = await ExtraHoursFinancialRecord.create([{
      request: current._id, student: user._id, studentNumber: current.studentNumber, term: current.term._id,
      amount: current.totalCost, settlementOption: 'next_installment', status: 'outstanding',
      deferredChargeReference: reference, installment, confirmedAt: now, recordDate: now
    }], { session });
    await setRequestSettlement(current, {
      option: 'next_installment', status: 'deferred_to_next_installment', action: 'deferred', actor: user._id,
      note: `Added to the ${installment.label}. Deferred charge ${reference}.`
    }, session);
    return created.toObject();
  });
  await notifyPayment(record, 'deferred_charge');
  return formatRecord(record);
}

export function formatRecord(record) {
  const request = record.request && typeof record.request === 'object' && record.request._id ? record.request : null;
  const student = record.student && typeof record.student === 'object' && record.student._id ? record.student : null;
  return {
    id: String(record._id),
    requestId: String(request?._id ?? record.request),
    student: student ? { id: String(student._id), fullName: student.fullName, email: student.email } : undefined,
    studentNumber: record.studentNumber,
    term: record.term?.season ? termLabel(record.term) : undefined,
    requestedHours: request?.requestedHours,
    amount: record.amount,
    currency: record.currency,
    settlementOption: record.settlementOption,
    method: record.method ?? null,
    cardBrand: record.cardBrand ?? null,
    status: record.status,
    attempt: record.attempt,
    transactionReference: record.transactionReference ?? null,
    deferredChargeReference: record.deferredChargeReference ?? null,
    reference: record.transactionReference ?? record.deferredChargeReference ?? null,
    installment: record.installment?.label ? record.installment : null,
    message: record.gatewayMessage ?? null,
    date: record.recordDate,
    paidAt: record.paidAt ?? null,
    confirmedAt: record.confirmedAt ?? null,
    createdAt: record.createdAt,
    reversalRequest: record.reversalRequest?.at ? record.reversalRequest : null,
    hasDocument: ['paid', 'outstanding'].includes(record.status),
    gatewaySessionId: record.status === 'pending' ? record.gatewaySessionId : undefined,
    // Req 102: set once a paid charge was refunded or a deferred charge cancelled.
    reversal: record.reversal?.action
      ? { action: record.reversal.action, reason: record.reversal.reason, at: record.reversal.at, byName: record.reversal.byName ?? null, byRole: record.reversal.byRole ?? null, removedCourses: record.reversal.removedCourses ?? [] }
      : null
  };
}

const recordPopulation = [
  { path: 'student', select: 'fullName email' },
  { path: 'request', select: 'requestedHours' },
  { path: 'term', select: 'academicYear season' }
];

// Req 97: the student's own payment and deferred-charge history.
export async function listMyRecords(user) {
  const pending = await ExtraHoursFinancialRecord.find({ student: user._id, status: 'pending' }).select('gatewaySessionId').lean();
  for (const record of pending) await syncGatewayRecord(record.gatewaySessionId);
  const records = await ExtraHoursFinancialRecord.find({ student: user._id }).sort({ recordDate: -1, _id: -1 }).populate(recordPopulation).lean();
  return records.map(formatRecord);
}

// Midnight at the start of a calendar day (YYYY-MM-DD) in the university time zone.
export function zonedDayStart(day, timeZone = UNIVERSITY_TIMEZONE) {
  const [year, month, date] = day.split('-').map(Number);
  const utcGuess = Date.UTC(year, month - 1, date);
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit'
  }).formatToParts(new Date(utcGuess)).map(part => [part.type, part.value]));
  const asZoned = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
  return new Date(utcGuess - (asZoned - utcGuess));
}

function parseDay(value, label) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
    throw new PaymentError(400, `Enter the ${label} date as YYYY-MM-DD.`);
  }
  return value;
}

function nextDay(day) {
  const value = new Date(`${day}T00:00:00Z`);
  value.setUTCDate(value.getUTCDate() + 1);
  return value.toISOString().slice(0, 10);
}

const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Req 99: one search box matching a student ID, request ID, transaction reference or
// deferred-charge reference. References match case-insensitively and may be typed without
// the date part (e.g. "TXN-7F3A9C21").
export function buildSearchFilter(rawSearch) {
  if (rawSearch === undefined || rawSearch === '') return null;
  if (typeof rawSearch !== 'string' || rawSearch.trim().length > 60) throw new PaymentError(400, 'Invalid search.');
  const search = rawSearch.trim().replace(/^[…#]+/, '');
  if (!search) return null;
  const or = [{ studentNumber: search }];
  if (/^[a-f0-9]{24}$/i.test(search)) or.push({ request: search });
  // The records list shows the last characters of a request ID, so those match as well.
  else if (/^[a-f0-9]{6,23}$/i.test(search)) {
    or.push({ $expr: { $regexMatch: { input: { $toString: '$request' }, regex: `${search.toLowerCase()}$` } } });
  }
  const upper = search.toUpperCase();
  const reference = /^(TXN|DEF)-(?:\d{8}-)?([A-F0-9]{8})$/.exec(upper);
  if (reference) {
    const pattern = new RegExp(`^${reference[1]}-\\d{8}-${reference[2]}$`);
    or.push(reference[1] === 'TXN' ? { transactionReference: pattern } : { deferredChargeReference: pattern });
  } else if (/^[A-Z0-9-]+$/.test(upper)) {
    const exact = new RegExp(`^${escapeRegex(upper)}$`);
    or.push({ transactionReference: exact }, { deferredChargeReference: exact });
  }
  return { $or: or };
}

// Reqs 99 and 100: the database filter for the search box and filters. Shared by the list
// (Req 98) and the export of the filtered records (Req 127), so both always match.
export function buildFinancialRecordFilter(query = {}) {
  const filter = {};
  const search = buildSearchFilter(query.search);
  if (search) Object.assign(filter, search);
  if (query.settlementOption && query.settlementOption !== 'all') {
    if (!RECORD_OPTIONS.includes(query.settlementOption)) throw new PaymentError(400, 'Invalid settlement option filter.');
    filter.settlementOption = query.settlementOption;
  }
  if (query.status && query.status !== 'all') {
    if (!RECORD_STATUSES.includes(query.status)) throw new PaymentError(400, 'Invalid status filter.');
    filter.status = query.status;
  }
  const from = query.from ? parseDay(query.from, 'from') : null;
  const to = query.to ? parseDay(query.to, 'to') : null;
  if (from && to && from > to) throw new PaymentError(400, 'The from date must be on or before the to date.');
  if (from || to) {
    filter.recordDate = {};
    if (from) filter.recordDate.$gte = zonedDayStart(from);
    if (to) filter.recordDate.$lt = zonedDayStart(nextDay(to));
  }
  return filter;
}

// Reqs 98, 99 and 100: Coordinator and Administrator list with search and filters.
export async function listFinancialRecords(query = {}) {
  const filter = buildFinancialRecordFilter(query);
  const page = query.page === undefined ? 1 : Number(query.page);
  if (!Number.isInteger(page) || page < 1 || page > 100000) throw new PaymentError(400, 'Invalid page.');
  const limit = 20;
  const [records, total] = await Promise.all([
    ExtraHoursFinancialRecord.find(filter).sort({ recordDate: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).populate(recordPopulation).lean(),
    ExtraHoursFinancialRecord.countDocuments(filter)
  ]);
  return { records: records.map(formatRecord), total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) };
}

// Req 94: data of a paid receipt or a deferred-payment confirmation. Students may open only
// their own; Coordinators and Administrators may open any.
export async function getSettlementDocument(recordId, user) {
  assertId(recordId, 'record ID');
  const filter = { _id: recordId };
  if (!['coordinator', 'administrator'].includes(user.role)) filter.student = user._id;
  const record = await ExtraHoursFinancialRecord.findOne(filter)
    .populate([{ path: 'student', select: 'fullName email student.studentId' }, { path: 'request', select: 'items requestedHours totalCost' }, { path: 'term', select: 'academicYear season' }])
    .lean();
  if (!record) throw new PaymentError(404, 'Record not found.');
  const base = {
    recordId: String(record._id),
    requestId: String(record.request._id),
    student: { fullName: record.student.fullName, email: record.student.email, studentId: record.studentNumber },
    term: termLabel(record.term),
    items: record.request.items.map(item => ({ code: item.code, name: item.name, creditHours: item.creditHours, pricePerHour: item.pricePerHour, subtotal: item.subtotal })),
    requestedHours: record.request.requestedHours,
    currency: record.currency
  };
  if (record.status === 'paid') {
    return {
      ...base,
      kind: 'payment_receipt',
      title: 'Payment Receipt',
      amountPaid: record.amount,
      paymentMethod: record.method === 'wallet' ? 'Nova wallet' : `Card via payment gateway${record.cardBrand ? ` (${record.cardBrand})` : ''}`,
      transactionReference: record.transactionReference,
      gatewayTransactionId: record.gatewayTransactionId ?? null,
      paidAt: record.paidAt
    };
  }
  if (record.status === 'outstanding') {
    return {
      ...base,
      kind: 'deferred_payment_confirmation',
      title: 'Deferred-Payment Confirmation',
      notice: 'This is not a payment receipt. No payment has been made yet; the amount below is due with the installment shown.',
      amountDue: record.amount,
      installment: record.installment?.label,
      installmentDueDate: record.installment?.dueDate,
      deferredChargeReference: record.deferredChargeReference,
      confirmedAt: record.confirmedAt
    };
  }
  throw new PaymentError(409, 'Only a paid payment or a confirmed deferral has a document.');
}
