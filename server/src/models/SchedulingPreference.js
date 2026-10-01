import mongoose from 'mongoose';

const { Schema, model } = mongoose;

const preferenceSchema = new Schema(
  {
    kind: { type: String, enum: ['preferred_day', 'avoided_day', 'preferred_time', 'avoided_time', 'preferred_group', 'day_off'], required: true },
    value: { type: String, required: true, trim: true },
    priority: { type: Number, required: true, min: 1 }
  },
  { _id: false }
);

const schedulingPreferenceSchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    term: { type: Schema.Types.ObjectId, ref: 'AcademicTerm', required: true },
    preferences: [preferenceSchema],
    note: { type: String, trim: true, maxlength: 1000 }
  },
  { timestamps: true }
);

schedulingPreferenceSchema.index({ student: 1, term: 1 }, { unique: true });

export default model('SchedulingPreference', schedulingPreferenceSchema);
