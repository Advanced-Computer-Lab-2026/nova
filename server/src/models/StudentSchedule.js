import mongoose from 'mongoose';

const { Schema, model } = mongoose;

const scheduledCourseSchema = new Schema(
  {
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    offering: { type: Schema.Types.ObjectId, ref: 'CourseOffering', required: true },
    slots: [{ type: Schema.Types.ObjectId }],
    // Recorded capacity reservations for assigned slots. Reconciliation backfills
    // existing assignments so removals release capacity exactly once.
    reservedSlots: [{ type: Schema.Types.ObjectId }]
  },
  { _id: false }
);

const studentScheduleSchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    term: { type: Schema.Types.ObjectId, ref: 'AcademicTerm', required: true },
    sourceTemplate: { type: Schema.Types.ObjectId, ref: 'ScheduleTemplate' },
    groupNumber: { type: String, trim: true },
    status: { type: String, enum: ['draft', 'ready_for_student_review', 'processed'], default: 'draft' },
    courses: [scheduledCourseSchema],
    processedAt: Date
  },
  { timestamps: true }
);

studentScheduleSchema.index({ student: 1, term: 1 }, { unique: true });

export default model('StudentSchedule', studentScheduleSchema);
