import mongoose from 'mongoose';

const { Schema, model } = mongoose;

const advisorAssignmentSchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    advisor: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    assignedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    assignedAt: { type: Date, default: Date.now },
    unassignedAt: Date
  },
  { timestamps: true }
);

advisorAssignmentSchema.index({ student: 1, unassignedAt: 1 });

export default model('AdvisorAssignment', advisorAssignmentSchema);
