import mongoose from 'mongoose';

const { Schema, model } = mongoose;

const scheduledCourseSchema = new Schema(
  {
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    offering: { type: Schema.Types.ObjectId, ref: 'CourseOffering', required: true },
    slots: [{ type: Schema.Types.ObjectId }]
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
    processedAt: Date,
    // Starts at 1 and goes up each time a processed schedule is reopened (req 82, 123).
    version: { type: Number, default: 1, min: 1 }
  },
  { timestamps: true }
);

studentScheduleSchema.index({ student: 1, term: 1 }, { unique: true });

export default model('StudentSchedule', studentScheduleSchema);
