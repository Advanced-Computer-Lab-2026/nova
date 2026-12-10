import mongoose from 'mongoose';

const { Schema, model } = mongoose;

// Feature 2: a connection request between two users, and once accepted, the connection itself.
// A removed connection is deleted, so a new request can be sent later.
const connectionSchema = new Schema(
  {
    requester: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    recipient: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    // Sorted "<idA>:<idB>", so the same two people can only have one connection document.
    pairKey: { type: String, required: true, unique: true },
    status: { type: String, enum: ['pending', 'accepted', 'declined'], default: 'pending' },
    respondedAt: Date,
    // The people (one or both of the pair) who let the other see their weekly availability.
    scheduleSharedBy: [{ type: Schema.Types.ObjectId, ref: 'User' }]
  },
  { timestamps: true }
);

connectionSchema.index({ requester: 1, status: 1 });
connectionSchema.index({ recipient: 1, status: 1 });

export const pairKeyOf = (first, second) => [String(first), String(second)].sort().join(':');

export default model('Connection', connectionSchema);
