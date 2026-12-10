import mongoose from 'mongoose';

const { Schema, model } = mongoose;

export const MEETING_REASONS = ['schedule_help', 'extra_hours', 'graduation_plan', 'exit_exam', 'academic_standing', 'other'];

// Extra feature E4-E10: a student's booking of an advisor's slot. The time and place are copied
// from the slot, so history stays correct after the slot is edited or deleted.
const advisingAppointmentSchema = new Schema(
  {
    slot: { type: Schema.Types.ObjectId, ref: 'AdvisingSlot' },
    advisor: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    date: { type: String, required: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    mode: { type: String, enum: ['in_person', 'online'], default: 'in_person' },
    location: { type: String, default: '' },
    onlineLink: { type: String, default: '' },
    reason: { type: String, enum: MEETING_REASONS, required: true },
    note: { type: String, trim: true, maxlength: 500, default: '' },
    status: { type: String, enum: ['booked', 'cancelled', 'rescheduled', 'attended', 'no_show'], default: 'booked' },
    cancelledBy: { type: Schema.Types.ObjectId, ref: 'User' },
    cancelReason: { type: String, trim: true, maxlength: 500 },
    cancelledAt: Date,
    rescheduledFrom: { type: Schema.Types.ObjectId, ref: 'AdvisingAppointment' },
    rescheduledTo: { type: Schema.Types.ObjectId, ref: 'AdvisingAppointment' },
    outcomeMarkedAt: Date,
    // Private: visible to advisors and the coordinator only (E8).
    meetingNotes: { type: String, trim: true, maxlength: 4000, default: '' },
    notesUpdatedAt: Date,
    reminderSentAt: Date
  },
  { timestamps: true }
);

advisingAppointmentSchema.index({ student: 1, status: 1, date: 1 });
advisingAppointmentSchema.index({ advisor: 1, status: 1, date: 1 });

export default model('AdvisingAppointment', advisingAppointmentSchema);
