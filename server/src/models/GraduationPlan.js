import mongoose from 'mongoose';

const { Schema, model } = mongoose;

// One upcoming Winter, Spring or Summer term of a graduation plan and the courses placed in it.
const planTermSchema = new Schema(
  {
    academicYear: { type: String, required: true, trim: true },
    season: { type: String, enum: ['winter', 'spring', 'summer'], required: true },
    courses: [{ type: Schema.Types.ObjectId, ref: 'Course' }]
  },
  { _id: false }
);

// A Coordinator decision on a submitted plan (reqs 113 / 109 use this history).
const decisionSchema = new Schema(
  {
    decision: { type: String, enum: ['accepted', 'rejected'], required: true },
    note: { type: String, trim: true },
    decidedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    decidedAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

// Statuses:
//   draft     - private to the creating Advisor; can be updated or deleted (reqs 104-106).
//               A rejected plan also returns to draft (req 113).
//   submitted - read-only, awaiting the Coordinator's decision (req 107).
//   accepted  - accepted by the Coordinator (req 113); visible to the student (req 114).
export const GRADUATION_PLAN_STATUSES = ['draft', 'submitted', 'accepted'];

const graduationPlanSchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    advisor: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    status: { type: String, enum: GRADUATION_PLAN_STATUSES, default: 'draft', index: true },
    terms: [planTermSchema],
    // The single failed course represented by an approved exit exam (reqs 108/109) instead of
    // being placed in a term (req 103/107). Empty when every course is placed.
    exitExamCourse: { type: Schema.Types.ObjectId, ref: 'Course' },
    // The credit-hour limit per term the plan was checked against when it was last saved.
    creditHourLimit: { type: Number, min: 0 },
    submittedAt: Date,
    decisions: [decisionSchema]
  },
  { timestamps: true }
);

graduationPlanSchema.index({ student: 1, advisor: 1, status: 1 });

export default model('GraduationPlan', graduationPlanSchema);
