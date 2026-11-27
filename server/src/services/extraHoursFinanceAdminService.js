import mongoose from 'mongoose';
import ExtraHoursFinancialRecord from '../models/ExtraHoursFinancialRecord.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import StudentSchedule from '../models/StudentSchedule.js';
import User from '../models/User.js';
import WalletTransaction from '../models/WalletTransaction.js';
import { formatCsvDate, toCsv } from '../utils/csv.js';
import { buildFinancialRecordFilter, formatRecord, PaymentError, termLabel } from './extraHoursPaymentService.js';
import { notifyCoordinatorEvent, notifyStudentEvent } from './notificationService.js';
import { releaseReservedSlots } from './scheduleCapacityService.js';
import { isExtraHoursActivated } from './extraHoursRules.js';

// Reqs 101, 102 and 127: the Coordinator and Administrator side of extra-hours financial records.

export const MAX_REVERSAL_REASON = 500;
const EDITABLE_SCHEDULE_STATUSES = ['draft', 'ready_for_student_review'];

function assertRecordId(recordId) {
  if (typeof recordId !== 'string' || !mongoose.isValidObjectId(recordId)) throw new PaymentError(400, 'Invalid record ID.');
}

async function withTransaction(work) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => { result = await work(session); });
    return result;
  } finally {
    await session.endSession();
  }
}

// Req 102: whether this record's charge can be refunded or cancelled right now, and why not.
// Eligible: a paid charge (refund) or an outstanding deferred charge (cancel) of an approved request
// whose hours are active, while the student's schedule for that term is not processed. A processed
// schedule must be reopened first (Req 82), so a final schedule never loses courses silently.
export async function findReversalEligibility(record, session = null) {
  const action = record.status === 'paid' ? 'refund' : record.status === 'outstanding' ? 'cancel' : null;
  if (record.status === 'refunded') return { allowed: false, action: null, reason: 'This payment was already refunded to the student\'s wallet.' };
  if (record.status === 'charge_cancelled') return { allowed: false, action: null, reason: 'This deferred charge was already cancelled.' };
  if (!action) return { allowed: false, action: null, reason: 'Only a paid charge can be refunded, or an outstanding deferred charge cancelled.' };

  const requestId = record.request?._id ?? record.request;
  const request = await ExtraHoursRequest.findById(requestId).select('student term items active decision settlementStatus').session(session).lean();
  const expected = action === 'refund' ? 'paid' : 'deferred_to_next_installment';
  if (!request || !request.active || request.decision !== 'approved' || request.settlementStatus !== expected) {
    return { allowed: false, action, reason: 'The extra-hours request of this record is no longer active.' };
  }

  const schedule = await StudentSchedule.findOne({ student: request.student, term: request.term }).select('status courses.course').session(session).lean();
  const coursesInSchedule = request.items
    .filter((item) => schedule?.courses.some((entry) => String(entry.course) === String(item.course)))
    .map((item) => item.code);
  if (schedule?.status === 'processed') {
    return {
      allowed: false, action, scheduleStatus: schedule.status, coursesToRemove: [],
      reason: 'The student\'s schedule for this term is processed. Reopen it first (Student Schedule → Reopen schedule), then come back.'
    };
  }
  return { allowed: true, action, reason: null, scheduleStatus: schedule?.status ?? null, coursesToRemove: coursesInSchedule };
}

// Req 101: everything about one record, for the details view.
export async function getFinancialRecordDetails(recordId) {
  assertRecordId(recordId);
  const record = await ExtraHoursFinancialRecord.findById(recordId).populate([
    { path: 'student', select: 'fullName email student.studentId' },
    { path: 'term', select: 'academicYear season' },
    {
      path: 'request',
      select: 'items requestedHours totalCost currency decision responseNote decidedAt settlementOption settlementStatus active history createdAt requestedBy decidedBy',
      populate: [
        { path: 'requestedBy', select: 'fullName email' },
        { path: 'decidedBy', select: 'fullName email' },
        { path: 'history.actor', select: 'fullName role' }
      ]
    },
    { path: 'walletTransaction', select: 'type amount balanceAfter description createdAt' },
    { path: 'reversal.walletTransaction', select: 'type amount balanceAfter description createdAt' }
  ]).lean();
  if (!record) throw new PaymentError(404, 'Record not found.');

  const [attempts, eligibility] = await Promise.all([
    ExtraHoursFinancialRecord.find({ request: record.request._id, _id: { $ne: record._id } })
      .sort({ recordDate: -1, _id: -1 })
      .select('amount currency settlementOption method status attempt transactionReference deferredChargeReference recordDate request student term studentNumber')
      .lean(),
    findReversalEligibility(record)
  ]);
  const request = record.request;
  const walletEntry = (entry) => (entry ? { type: entry.type, amount: entry.amount, balanceAfter: entry.balanceAfter, description: entry.description, at: entry.createdAt } : null);

  return {
    record: {
      ...formatRecord(record),
      student: { fullName: record.student.fullName, email: record.student.email, studentId: record.studentNumber },
      term: termLabel(record.term),
      gatewayTransactionId: record.gatewayTransactionId ?? null,
      failedAt: record.failedAt ?? null,
      cancelledAt: record.cancelledAt ?? null,
      walletTransaction: walletEntry(record.walletTransaction),
      reversalWalletTransaction: walletEntry(record.reversal?.walletTransaction)
    },
    request: {
      id: String(request._id),
      items: request.items.map((item) => ({ code: item.code, name: item.name, creditHours: item.creditHours, repeated: item.repeated, pricePerHour: item.pricePerHour, subtotal: item.subtotal })),
      requestedHours: request.requestedHours,
      totalCost: request.totalCost,
      currency: request.currency,
      requestedBy: request.requestedBy ? { fullName: request.requestedBy.fullName, email: request.requestedBy.email } : null,
      submittedAt: request.createdAt,
      decision: request.decision,
      decidedBy: request.decidedBy?.fullName ?? null,
      decidedAt: request.decidedAt ?? null,
      responseNote: request.responseNote || null,
      settlementOption: request.settlementOption,
      settlementStatus: request.settlementStatus,
      hoursActive: isExtraHoursActivated(request),
      history: (request.history ?? []).map((event) => ({
        action: event.action,
        actor: event.actor?.fullName ?? null,
        actorRole: event.actor?.role ?? null,
        note: event.note || null,
        at: event.occurredAt,
        settlementStatus: event.settlementStatus
      }))
    },
    otherAttempts: attempts.map(formatRecord),
    reversal: eligibility
  };
}

// Takes the request's courses out of a draft or review-ready schedule and frees their seats.
// Returns the course codes that were removed. Processed schedules are never changed here.
async function removeRequestCoursesFromSchedule(request, session) {
  const schedule = await StudentSchedule.findOne({ student: request.student, term: request.term }).session(session);
  if (!schedule || !EDITABLE_SCHEDULE_STATUSES.includes(schedule.status)) return [];
  const requested = new Map(request.items.map((item) => [String(item.course), item.code]));
  const entries = schedule.courses.filter((entry) => requested.has(String(entry.course)));
  if (!entries.length) return [];
  for (const entry of entries) {
    const reserved = (entry.reservedSlots ?? []).map(String);
    if (reserved.length) await releaseReservedSlots({ offeringId: entry.offering, slotIds: reserved, session });
  }
  const courseIds = entries.map((entry) => entry.course);
  const updated = await StudentSchedule.findOneAndUpdate(
    { _id: schedule._id, status: { $in: EDITABLE_SCHEDULE_STATUSES } },
    { $pull: { courses: { course: { $in: courseIds } } } },
    { session }
  );
  if (!updated) throw new PaymentError(409, 'The student\'s schedule changed in the meantime. Refresh and try again.');
  return entries.map((entry) => requested.get(String(entry.course)));
}

export async function requestFinancialReversal(recordId, user, reason) {
  assertRecordId(recordId);
  const note = typeof reason === 'string' ? reason.trim() : '';
  if (!note || note.length > MAX_REVERSAL_REASON) throw new PaymentError(400, 'Enter a reason of 1–500 characters.');
  await withTransaction(async session => {
    const record = await ExtraHoursFinancialRecord.findOne({ _id: recordId, student: user._id }).session(session).lean();
    if (!record) throw new PaymentError(404, 'Record not found.');
    const eligibility = await findReversalEligibility(record, session);
    if (!eligibility.allowed) throw new PaymentError(409, eligibility.reason);
    const requested = await ExtraHoursFinancialRecord.findOneAndUpdate(
      { _id: recordId, student: user._id, status: record.status, 'reversalRequest.at': { $exists: false } },
      { $set: { reversalRequest: { reason: note, at: new Date() } } }, { session, returnDocument: 'after' }
    ).lean();
    if (!requested) throw new PaymentError(409, 'A reversal was already requested or the record changed.');
    await notifyCoordinatorEvent({ studentId: user._id, event: 'financial_reversal_pending', session,
      details: `Review the requested ${eligibility.action === 'refund' ? 'refund' : 'deferred-charge cancellation'} for student ${record.studentNumber}. Reason: ${note}`,
      relatedEntity: { model: 'ExtraHoursFinancialRecord', id: record._id } });
  });
}

// Req 102: refund a paid charge to the student's wallet, or cancel an outstanding deferred charge.
// Both revoke the extra hours (the request stops being active, so its hours no longer count) and
// take the request's courses out of a not-yet-processed schedule. Everything happens in one
// transaction, and the record's status is changed conditionally so it can never be refunded twice.
export async function reverseFinancialRecord(recordId, user, { reason } = {}) {
  assertRecordId(recordId);
  const note = typeof reason === 'string' ? reason.trim() : '';
  if (!note) throw new PaymentError(400, 'Write the reason for the refund or cancellation.');
  if (note.length > MAX_REVERSAL_REASON) throw new PaymentError(400, `The reason must be ${MAX_REVERSAL_REASON} characters or fewer.`);

  const result = await withTransaction(async (session) => {
    const record = await ExtraHoursFinancialRecord.findById(recordId).session(session).lean();
    if (!record) throw new PaymentError(404, 'Record not found.');
    const eligibility = await findReversalEligibility(record, session);
    if (!eligibility.allowed) throw new PaymentError(409, eligibility.reason);
    const refund = eligibility.action === 'refund';
    const now = new Date();
    const reversal = { action: refund ? 'refunded' : 'charge_cancelled', reason: note, by: user._id, byName: user.fullName, byRole: user.role, at: now };

    // Conditional on the current status: a second refund of the same payment finds nothing to change.
    const reversed = await ExtraHoursFinancialRecord.findOneAndUpdate(
      { _id: record._id, status: refund ? 'paid' : 'outstanding' },
      { $set: { status: refund ? 'refunded' : 'charge_cancelled', reversal } },
      { returnDocument: 'after', session }
    ).lean();
    if (!reversed) throw new PaymentError(409, refund ? 'This payment was already refunded.' : 'This deferred charge was already cancelled.');

    if (refund) {
      // Touching the student serializes wallet changes, like the wallet payment does.
      await User.updateOne({ _id: record.student }, { $currentDate: { updatedAt: true } }, { session, timestamps: false });
      const latest = await WalletTransaction.findOne({ student: record.student }).sort({ createdAt: -1, _id: -1 }).session(session).lean();
      const balance = latest?.balanceAfter ?? 0;
      const reference = record.transactionReference ?? String(record._id);
      const [credit] = await WalletTransaction.create([{
        student: record.student, type: 'credit', amount: record.amount, balanceAfter: balance + record.amount,
        description: `Refund of extra-hours payment ${reference}`,
        relatedEntity: { model: 'ExtraHoursFinancialRecord', id: record._id }
      }], { session });
      reversal.walletTransaction = credit._id;
    }

    const request = await ExtraHoursRequest.findOneAndUpdate(
      { _id: record.request, active: true, decision: 'approved', settlementStatus: refund ? 'paid' : 'deferred_to_next_installment' },
      {
        $set: { active: false, settlementStatus: refund ? 'refunded' : 'cancelled' },
        $push: {
          history: {
            action: refund ? 'refunded' : 'deferred_charge_cancelled', actor: user._id, occurredAt: now, decision: 'approved',
            settlementStatus: refund ? 'refunded' : 'cancelled',
            note: refund
              ? `Refunded ${record.amount} ${record.currency} to the student's wallet. The extra hours were revoked. Reason: ${note}`
              : `Deferred charge ${record.deferredChargeReference ?? ''} removed from the ${record.installment?.label ?? 'next installment'}. The extra hours were revoked. Reason: ${note}`
          }
        }
      },
      { returnDocument: 'after', session }
    );
    if (!request) throw new PaymentError(409, 'The extra-hours request changed in the meantime. Refresh and try again.');

    reversal.removedCourses = await removeRequestCoursesFromSchedule(request, session);
    await ExtraHoursFinancialRecord.updateOne({ _id: record._id }, { $set: { reversal } }, { session });
    return { record: reversed, refund };
  });

  try {
    await notifyStudentEvent({
      studentId: result.record.student,
      event: result.refund ? 'refund' : 'deferred_charge_cancelled',
      relatedEntity: { model: 'ExtraHoursFinancialRecord', id: result.record._id }
    });
  } catch (error) {
    console.error('Refund notification failed:', error.message);
  }
  return getFinancialRecordDetails(String(result.record._id));
}

const EXPORT_COLUMNS = [
  'Student ID', 'Student name', 'Request ID', 'Term', 'Extra hours', 'Amount (EGP)', 'Settlement option', 'Method',
  'Status', 'Transaction reference', 'Deferred-charge reference', 'Installment', 'Date', 'Refunded / cancelled on', 'Refund / cancellation reason'
];
const OPTION_LABELS = { pay_now: 'Pay now', next_installment: 'Next university installment' };
const METHOD_LABELS = { wallet: 'Wallet', gateway: 'Card (payment gateway)' };
const STATUS_LABELS = {
  pending: 'Checkout open', paid: 'Paid', failed: 'Failed', cancelled: 'Cancelled', outstanding: 'Outstanding',
  refunded: 'Refunded', charge_cancelled: 'Charge cancelled'
};

export function financialRecordsToCsv(records) {
  const rows = records.map((record) => [
    record.studentNumber,
    record.student?.fullName,
    record.requestId,
    record.term,
    record.requestedHours,
    record.amount,
    OPTION_LABELS[record.settlementOption] ?? record.settlementOption,
    METHOD_LABELS[record.method] ?? '',
    STATUS_LABELS[record.status] ?? record.status,
    record.transactionReference,
    record.deferredChargeReference,
    record.installment?.label,
    formatCsvDate(record.date),
    formatCsvDate(record.reversal?.at),
    record.reversal?.reason
  ]);
  return toCsv(EXPORT_COLUMNS, rows);
}

// Req 127: every record matching the current search and filters (all pages), as CSV.
export async function exportFinancialRecords(query = {}) {
  const filter = buildFinancialRecordFilter(query);
  const records = await ExtraHoursFinancialRecord.find(filter)
    .sort({ recordDate: -1, _id: -1 })
    .populate([{ path: 'student', select: 'fullName email' }, { path: 'request', select: 'requestedHours' }, { path: 'term', select: 'academicYear season' }])
    .lean();
  return financialRecordsToCsv(records.map(formatRecord));
}
