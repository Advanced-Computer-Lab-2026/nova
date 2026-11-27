import mongoose from 'mongoose';

// Reqs 90-100: one financial record per settlement attempt of an approved extra-hours request.
// A "pay now" attempt is paid with the wallet or the sandbox gateway; a gateway attempt can fail or
// be cancelled and then retried (Req 93), which creates a new record. A "next installment" choice
// creates one outstanding deferred charge (Req 92). Card details are never stored here.
export const RECORD_OPTIONS = ['pay_now', 'next_installment'];
export const RECORD_METHODS = ['wallet', 'gateway'];
// Req 102: a paid record can become 'refunded' and an outstanding deferred charge 'charge_cancelled'.
export const RECORD_STATUSES = ['pending', 'paid', 'failed', 'cancelled', 'outstanding', 'refunded', 'charge_cancelled'];

const { Schema, model } = mongoose;

const schema = new Schema({
  request: { type: Schema.Types.ObjectId, ref: 'ExtraHoursRequest', required: true, index: true },
  student: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  studentNumber: { type: String, required: true, index: true },
  term: { type: Schema.Types.ObjectId, ref: 'AcademicTerm', required: true },
  amount: { type: Number, required: true, min: 0 },
  currency: { type: String, default: 'EGP', enum: ['EGP'] },
  settlementOption: { type: String, enum: RECORD_OPTIONS, required: true },
  // Only for pay_now records.
  method: { type: String, enum: RECORD_METHODS },
  status: { type: String, enum: RECORD_STATUSES, required: true },
  // 1 for the first gateway attempt of a request, 2 for the first retry, and so on.
  attempt: { type: Number, min: 1, default: 1 },
  // Paid records: e.g. TXN-20261118-7F3A9C21. Deferred records: e.g. DEF-20261118-1B2C3D4E.
  transactionReference: { type: String, trim: true },
  deferredChargeReference: { type: String, trim: true },
  gatewaySessionId: { type: String },
  gatewayTransactionId: { type: String },
  // e.g. "Visa": the gateway reports only the brand, never the card number.
  cardBrand: { type: String },
  gatewayMessage: { type: String, trim: true, maxlength: 300 },
  walletTransaction: { type: Schema.Types.ObjectId, ref: 'WalletTransaction' },
  installment: {
    label: String,
    dueDate: Date
  },
  paidAt: Date,
  confirmedAt: Date,
  failedAt: Date,
  cancelledAt: Date,
  // The relevant date of the record (paid, confirmed, failed, cancelled or started) used for
  // the date filter (Req 100) and shown in the record lists (Reqs 97 and 98).
  recordDate: { type: Date, required: true, default: Date.now, index: true },
  // Req 102: the reversal history of a refunded payment or cancelled deferred charge. It is
  // kept on the record; nothing about the original payment is deleted.
  reversalRequest: { at: Date, reason: { type: String, maxlength: 500 } },
  reversal: {
    action: { type: String, enum: ['refunded', 'charge_cancelled'] },
    reason: { type: String, trim: true, maxlength: 500 },
    by: { type: Schema.Types.ObjectId, ref: 'User' },
    byName: String,
    byRole: String,
    at: Date,
    walletTransaction: { type: Schema.Types.ObjectId, ref: 'WalletTransaction' },
    removedCourses: [String]
  }
}, { timestamps: true });

schema.index({ transactionReference: 1 }, { unique: true, partialFilterExpression: { transactionReference: { $type: 'string' } } });
schema.index({ deferredChargeReference: 1 }, { unique: true, partialFilterExpression: { deferredChargeReference: { $type: 'string' } } });
schema.index({ gatewaySessionId: 1 }, { unique: true, partialFilterExpression: { gatewaySessionId: { $type: 'string' } } });
// At most one paid or outstanding record per request, even under concurrent requests.
schema.index({ request: 1 }, { unique: true, partialFilterExpression: { status: { $in: ['paid', 'outstanding'] } }, name: 'one_settlement_per_request' });
// At most one open gateway checkout per request.
schema.index({ request: 1 }, { unique: true, partialFilterExpression: { status: 'pending' }, name: 'one_open_checkout_per_request' });
schema.index({ status: 1, settlementOption: 1, recordDate: -1 });

export default model('ExtraHoursFinancialRecord', schema);
