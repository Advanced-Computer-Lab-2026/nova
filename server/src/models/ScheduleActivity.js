import mongoose from 'mongoose';

const { Schema, model } = mongoose;
const scheduleActivitySchema = new Schema({
  student: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  studentId: { type: String, required: true, index: true },
  schedule: { type: Schema.Types.ObjectId, ref: 'StudentSchedule', required: true },
  action: { type: String, enum: ['processed', 'reopened'], required: true, index: true },
  scheduleVersion: { type: Number, required: true },
  staffFullName: { type: String, required: true },
  staffEmail: { type: String, required: true },
  staffRole: { type: String, required: true },
  occurredAt: { type: Date, required: true, default: Date.now, index: true },
  reopeningReason: { type: String, trim: true, maxlength: 1000 }
}, { timestamps: true });

scheduleActivitySchema.index({ student: 1, occurredAt: -1 });
export default model('ScheduleActivity', scheduleActivitySchema);
