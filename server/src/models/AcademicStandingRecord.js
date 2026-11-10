import mongoose from 'mongoose';

const { Schema, model } = mongoose;

const academicStandingRecordSchema = new Schema({
  student: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  term: { type: Schema.Types.ObjectId, ref: 'AcademicTerm', required: true },
  standing: { type: String, required: true, trim: true, lowercase: true },
  warningClaimedAt: Date,
  warningSentAt: Date
}, { timestamps: true });

academicStandingRecordSchema.index({ student: 1, term: 1 }, { unique: true });
export default model('AcademicStandingRecord', academicStandingRecordSchema);
