import mongoose from 'mongoose';

const { Schema, model } = mongoose;

// Req 81, 82 and 123: an automatically recorded schedule processing or reopening action.
// Staff and student details are copied in, so an entry stays correct even if an account
// is renamed or deleted later.
const scheduleActivitySchema = new Schema(
  {
    action: { type: String, enum: ['processed', 'reopened'], required: true },
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    studentId: { type: String, required: true, trim: true },
    schedule: { type: Schema.Types.ObjectId, ref: 'StudentSchedule', required: true },
    term: { type: Schema.Types.ObjectId, ref: 'AcademicTerm', required: true },
    scheduleVersion: { type: Number, required: true, min: 1 },
    staff: {
      user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
      fullName: { type: String, required: true, trim: true },
      email: { type: String, required: true, trim: true, lowercase: true },
      role: { type: String, required: true }
    },
    // Required when the action is 'reopened' (req 82).
    reason: { type: String, trim: true, maxlength: 1000 }
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

scheduleActivitySchema.index({ createdAt: -1 });
scheduleActivitySchema.index({ student: 1, createdAt: -1 });
scheduleActivitySchema.index({ action: 1, createdAt: -1 });

export default model('ScheduleActivity', scheduleActivitySchema);
