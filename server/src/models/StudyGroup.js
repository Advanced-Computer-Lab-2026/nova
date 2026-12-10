import mongoose from 'mongoose';

const { Schema, model } = mongoose;

const memberSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    joinedAt: { type: Date, default: Date.now },
    // true: the session is on the member's personal schedule; false: in the group, session skipped.
    attending: { type: Boolean, default: true },
    skippedAt: Date
  },
  { _id: false }
);

// Feature 3: a study group for one course in one term, with its meeting (campus date and times).
const studyGroupSchema = new Schema(
  {
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    term: { type: Schema.Types.ObjectId, ref: 'AcademicTerm', required: true },
    organizer: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, trim: true, maxlength: 80, default: '' },
    location: { type: String, trim: true, required: true, maxlength: 120 },
    date: { type: String, required: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    members: [memberSchema]
  },
  { timestamps: true }
);

studyGroupSchema.index({ term: 1, course: 1, date: 1 });
studyGroupSchema.index({ 'members.user': 1, date: 1 });

export default model('StudyGroup', studyGroupSchema);
