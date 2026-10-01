import mongoose from 'mongoose';

const { Schema, model } = mongoose;

const academicTermSchema = new Schema(
  {
    academicYear: { type: String, required: true, trim: true },
    season: { type: String, enum: ['winter', 'spring', 'summer'], required: true },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    teachingStartDate: { type: Date, required: true },
    teachingEndDate: { type: Date, required: true },
    advisingDeadline: { type: Date, required: true },
    wholeScheduleSwapDeadline: { type: Date, required: true }
  },
  { timestamps: true }
);

academicTermSchema.index({ academicYear: 1, season: 1 }, { unique: true });

export default model('AcademicTerm', academicTermSchema);
