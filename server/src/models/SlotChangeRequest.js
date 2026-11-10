import mongoose from 'mongoose';

const { Schema, model } = mongoose;

// Reqs 40-48: an advising student asks to change one lecture, tutorial or lab slot
// of their completed schedule while it is Ready for Student Review.

export const SlotChangeStatus = Object.freeze({
  PENDING: 'pending',
  APPROVED: 'approved',
  REJECTED: 'rejected',
  WITHDRAWN: 'withdrawn'
});

export const slotChangeStatusValues = Object.values(SlotChangeStatus);

// The names shown to users (req 41: Pending, Approved, Rejected and Withdrawn).
export const SlotChangeStatusLabel = Object.freeze({
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn'
});

export const MAX_SLOT_CHANGE_NOTE_LENGTH = 500;

// A copy of a slot's details at the time of the request, so the request stays readable
// even after the schedule or the offering changes.
const slotSnapshotSchema = new Schema(
  {
    slotId: { type: Schema.Types.ObjectId, required: true },
    type: { type: String, enum: ['lecture', 'tutorial', 'lab'], required: true },
    groupNumber: { type: String, trim: true },
    day: { type: String, trim: true },
    startTime: { type: String, trim: true },
    endTime: { type: String, trim: true },
    room: { type: String, trim: true }
  },
  { _id: false }
);

const slotChangeRequestSchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    schedule: { type: Schema.Types.ObjectId, ref: 'StudentSchedule', required: true },
    term: { type: Schema.Types.ObjectId, ref: 'AcademicTerm', required: true },
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    offering: { type: Schema.Types.ObjectId, ref: 'CourseOffering', required: true },
    componentType: { type: String, enum: ['lecture', 'tutorial', 'lab'], required: true },
    currentSlot: { type: slotSnapshotSchema, required: true },
    preferenceNote: { type: String, trim: true, maxlength: MAX_SLOT_CHANGE_NOTE_LENGTH, default: '' },
    status: { type: String, enum: slotChangeStatusValues, default: SlotChangeStatus.PENDING },
    // Filled in by req 48 when an Advisor or Coordinator approves or rejects the request.
    response: {
      note: { type: String, trim: true, maxlength: MAX_SLOT_CHANGE_NOTE_LENGTH },
      respondedBy: { type: Schema.Types.ObjectId, ref: 'User' },
      respondedAt: Date,
      replacementSlot: slotSnapshotSchema
    },
    withdrawnAt: Date
  },
  { timestamps: true }
);

// One pending request per slot of a schedule, enforced by the database so a double
// submit cannot create two.
slotChangeRequestSchema.index(
  { schedule: 1, 'currentSlot.slotId': 1 },
  { unique: true, partialFilterExpression: { status: SlotChangeStatus.PENDING } }
);
slotChangeRequestSchema.index({ student: 1, createdAt: -1 });

// Req 48: a schedule stays Ready for Student Review until all pending requests are resolved.
// Processing a schedule (req 81) can use this to check that nothing is still pending.
slotChangeRequestSchema.statics.hasPendingForSchedule = function hasPendingForSchedule(scheduleId) {
  return this.exists({ schedule: scheduleId, status: SlotChangeStatus.PENDING });
};
slotChangeRequestSchema.index({ status: 1, createdAt: -1 });

export default model('SlotChangeRequest', slotChangeRequestSchema);
