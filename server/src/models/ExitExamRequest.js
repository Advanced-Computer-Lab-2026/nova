import mongoose from 'mongoose';

const { Schema, model } = mongoose;

// Req 108: an Advisor requests an exit exam for an advising student who has exactly one
// remaining failed course that cannot be repeated before graduation.
// Req 109: a Coordinator approves or rejects it with a response note.
// Req 115: the advising student views the status and the Coordinator's response.
// Req 103/107 (graduation plans): an approved exit exam may replace that single failed course.

export const ExitExamStatus = Object.freeze({
  PENDING: 'pending',
  APPROVED: 'approved',
  REJECTED: 'rejected'
});

export const exitExamStatusValues = Object.values(ExitExamStatus);

// The names shown to users.
export const ExitExamStatusLabel = Object.freeze({
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected'
});

// Why the course cannot be placed in the next Winter, Spring or Summer term.
export const ExitExamReason = Object.freeze({
  COURSE_NOT_OFFERED: 'course_not_offered',
  NO_VALID_PLACEMENT: 'no_valid_placement',
  OTHER: 'other'
});

export const exitExamReasonValues = Object.values(ExitExamReason);

export const ExitExamReasonLabel = Object.freeze({
  course_not_offered: 'Course not offered in the next terms',
  no_valid_placement: 'No valid placement remaining',
  other: 'Other'
});

export const MIN_EXIT_EXAM_EXPLANATION_LENGTH = 10;
export const MAX_EXIT_EXAM_EXPLANATION_LENGTH = 1000;
export const MAX_EXIT_EXAM_NOTE_LENGTH = 1000;

// A request blocks a new one for the same student and course while it is pending or approved.
const OPEN_STATUSES = [ExitExamStatus.PENDING, ExitExamStatus.APPROVED];

const exitExamRequestSchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    // A copy of the course at request time, so the request stays readable if the catalogue changes.
    courseSnapshot: {
      code: { type: String, trim: true, required: true },
      name: { type: String, trim: true, required: true },
      creditHours: { type: Number, min: 0 }
    },
    // The student's last failed attempt of the course, for the Coordinator's decision (req 109).
    lastFailedAttempt: {
      academicYear: { type: String, trim: true },
      season: { type: String, trim: true },
      grade: { type: String, trim: true }
    },
    reasonType: { type: String, enum: exitExamReasonValues, required: true },
    explanation: {
      type: String,
      trim: true,
      required: true,
      minlength: MIN_EXIT_EXAM_EXPLANATION_LENGTH,
      maxlength: MAX_EXIT_EXAM_EXPLANATION_LENGTH
    },
    requestedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: exitExamStatusValues, default: ExitExamStatus.PENDING },
    // Filled in by req 109 when a Coordinator approves or rejects the request.
    decision: {
      note: { type: String, trim: true, maxlength: MAX_EXIT_EXAM_NOTE_LENGTH },
      decidedBy: { type: Schema.Types.ObjectId, ref: 'User' },
      decidedAt: Date
    }
  },
  { timestamps: true }
);

// No second request for the same student and course while one is pending or approved,
// enforced by the database so a double submit cannot create two. After a rejection a new
// request is allowed.
exitExamRequestSchema.index(
  { student: 1, course: 1 },
  { unique: true, partialFilterExpression: { status: { $in: OPEN_STATUSES } } }
);
exitExamRequestSchema.index({ student: 1, createdAt: -1 }); // req 115
exitExamRequestSchema.index({ status: 1, createdAt: -1 }); // req 109

// For graduation plans (req 103/107): may this course be represented by an exit exam?
exitExamRequestSchema.statics.hasApproved = function hasApproved(studentId, courseId) {
  return this.exists({ student: studentId, course: courseId, status: ExitExamStatus.APPROVED })
    .then(Boolean);
};

// For graduation plans (req 103/107): the student's approved exit-exam request, or null.
exitExamRequestSchema.statics.findApprovedForStudent = function findApprovedForStudent(studentId) {
  return this.findOne({ student: studentId, status: ExitExamStatus.APPROVED }).sort({ createdAt: -1 });
};

export default model('ExitExamRequest', exitExamRequestSchema);
