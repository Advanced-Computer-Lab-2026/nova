import mongoose from 'mongoose';

const { Schema, model } = mongoose;

const attemptedCourseSchema = new Schema(
  {
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    status: { type: String, enum: ['completed', 'current', 'remaining', 'failed', 'unattended'], required: true },
    grade: { type: String, trim: true },
    creditHours: { type: Number, min: 0 },
    season: { type: String, enum: ['winter', 'spring', 'summer', 'first_makeup', 'second_makeup'] }
  },
  { _id: false }
);

const academicRecordSchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    academicYear: { type: String, required: true, trim: true },
    courses: [attemptedCourseSchema]
  },
  { timestamps: true }
);

academicRecordSchema.index({ student: 1, academicYear: 1 }, { unique: true });

export default model('AcademicRecord', academicRecordSchema);
