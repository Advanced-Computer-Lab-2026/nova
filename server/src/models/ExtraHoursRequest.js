import mongoose from 'mongoose';

export const DECISIONS = ['pending', 'approved', 'rejected', 'withdrawn'];
export const SETTLEMENT_OPTIONS = ['none', 'pay_now', 'next_installment'];
export const SETTLEMENT_STATUSES = ['not_available', 'awaiting_payment_choice', 'paid', 'deferred_to_next_installment', 'failed', 'cancelled', 'refunded'];
const { Schema, model } = mongoose;

const itemSchema = new Schema({
  course: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
  code: { type: String, required: true },
  name: { type: String, required: true },
  creditHours: { type: Number, required: true, min: 1 },
  repeated: { type: Boolean, required: true },
  pricePerHour: { type: Number, required: true },
  subtotal: { type: Number, required: true }
}, { _id: false });

const eventSchema = new Schema({
  action: { type: String, required: true },
  actor: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  note: { type: String, maxlength: 2000, default: '' },
  occurredAt: { type: Date, default: Date.now },
  decision: { type: String, enum: DECISIONS, required: true },
  settlementStatus: { type: String, enum: SETTLEMENT_STATUSES, required: true }
}, { _id: false });

const schema = new Schema({
  student: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  studentNumber: { type: String, required: true },
  requestedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  term: { type: Schema.Types.ObjectId, ref: 'AcademicTerm', required: true },
  items: { type: [itemSchema], required: true },
  requestedHours: { type: Number, required: true, min: 1 },
  totalCost: { type: Number, required: true, min: 0 },
  currency: { type: String, default: 'EGP', enum: ['EGP'] },
  eligibility: {
    onProbation: Boolean,
    graduatingWithinOneYear: Boolean,
    graduationEvidence: String,
    standardHours: Number,
    scheduledHours: Number,
    totalHours: Number,
    maximumHours: Number,
    checkedAt: Date
  },
  decision: { type: String, enum: DECISIONS, default: 'pending' },
  responseNote: { type: String, maxlength: 2000, default: '' },
  decidedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  decidedAt: Date,
  settlementOption: { type: String, enum: SETTLEMENT_OPTIONS, default: 'none' },
  settlementStatus: { type: String, enum: SETTLEMENT_STATUSES, default: 'not_available' },
  active: { type: Boolean, default: true },
  history: [eventSchema]
}, { timestamps: true });

// One active request per student and term prevents parallel requests bypassing the hour cap.
schema.index({ student: 1, term: 1 }, { unique: true, partialFilterExpression: { active: true } });
schema.index({ studentNumber: 1, createdAt: -1 });
schema.index({ requestedBy: 1, decision: 1, settlementStatus: 1 });
export default model('ExtraHoursRequest', schema);
