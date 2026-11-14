import mongoose from 'mongoose';

const { Schema, model } = mongoose;

// Reqs 35-39: a normal student's request to swap their whole schedule (their standard group)
// for one of several other groups that have exactly the same courses.
export const SwapStatus = Object.freeze({
  OPEN: 'open',
  COMPLETED: 'completed',
  WITHDRAWN: 'withdrawn',
  EXPIRED: 'expired'
});

export const SwapStatusLabel = Object.freeze({
  open: 'Open',
  completed: 'Completed',
  withdrawn: 'Withdrawn',
  expired: 'Expired'
});

const desiredGroupSchema = new Schema(
  {
    template: { type: Schema.Types.ObjectId, ref: 'ScheduleTemplate', required: true },
    groupNumber: { type: String, required: true, trim: true }
  },
  { _id: false }
);

const wholeScheduleSwapRequestSchema = new Schema(
  {
    requester: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    term: { type: Schema.Types.ObjectId, ref: 'AcademicTerm', required: true },
    requesterSchedule: { type: Schema.Types.ObjectId, ref: 'StudentSchedule', required: true },
    requesterTemplate: { type: Schema.Types.ObjectId, ref: 'ScheduleTemplate', required: true },
    requesterGroupNumber: { type: String, required: true, trim: true },
    // Sorted course codes. A completer must hold exactly this set of courses.
    courseCodes: { type: [String], required: true },
    desiredGroups: {
      type: [desiredGroupSchema],
      validate: { validator: (groups) => groups.length > 0, message: 'Select at least one desired group.' }
    },
    // Copies of the schedules as they were when the request was made / completed, so the
    // request can still be shown after the schedules have been exchanged.
    requesterCourses: { type: Schema.Types.Mixed, default: [] },
    status: { type: String, enum: Object.values(SwapStatus), default: SwapStatus.OPEN },
    completedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    completerSchedule: { type: Schema.Types.ObjectId, ref: 'StudentSchedule' },
    completerTemplate: { type: Schema.Types.ObjectId, ref: 'ScheduleTemplate' },
    completerGroupNumber: { type: String, trim: true },
    completerCourses: { type: Schema.Types.Mixed },
    completedAt: Date,
    withdrawnAt: Date,
    withdrawnReason: { type: String, trim: true },
    expiredAt: Date
  },
  { timestamps: true }
);

// A student can have only one open request per term (req 35).
wholeScheduleSwapRequestSchema.index(
  { requester: 1, term: 1 },
  { unique: true, partialFilterExpression: { status: SwapStatus.OPEN } }
);
wholeScheduleSwapRequestSchema.index({ term: 1, status: 1, 'desiredGroups.template': 1 });
wholeScheduleSwapRequestSchema.index({ completedBy: 1 });

export default model('WholeScheduleSwapRequest', wholeScheduleSwapRequestSchema);
