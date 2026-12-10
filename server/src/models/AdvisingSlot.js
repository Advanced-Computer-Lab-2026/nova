import mongoose from 'mongoose';

const { Schema, model } = mongoose;

// Extra feature E1: one bookable office-hour slot of an advisor (campus date and times).
const advisingSlotSchema = new Schema(
  {
    advisor: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    date: { type: String, required: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    durationMinutes: { type: Number, required: true, min: 5 },
    mode: { type: String, enum: ['in_person', 'online'], default: 'in_person' },
    location: { type: String, trim: true, maxlength: 120, default: '' },
    onlineLink: { type: String, trim: true, maxlength: 500, default: '' },
    isBooked: { type: Boolean, default: false }
  },
  { timestamps: true }
);

advisingSlotSchema.index({ advisor: 1, date: 1, startTime: 1 });

export default model('AdvisingSlot', advisingSlotSchema);
