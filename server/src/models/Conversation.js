import mongoose from 'mongoose';

const { Schema, model } = mongoose;

// Feature 1: a private conversation between exactly two users.
// - direct: between connections (sending needs an accepted connection)
// - lost_found: the temporary chat a possible owner opens with a finder (Feature 4)
const conversationSchema = new Schema(
  {
    kind: { type: String, enum: ['direct', 'lost_found'], default: 'direct' },
    participants: [{ type: Schema.Types.ObjectId, ref: 'User', required: true }],
    // Direct conversations: sorted participant ids, so a pair has one regular conversation.
    pairKey: { type: String },
    lostFoundItem: { type: Schema.Types.ObjectId, ref: 'LostFoundItem' },
    status: { type: String, enum: ['active', 'closed'], default: 'active' },
    closedAt: Date,
    closedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    // lost_found chats: what the participant who finished the chat answered.
    outcome: { type: String, enum: ['returned', 'not_returned', 'claimant_reported_returned'] },
    mutedBy: [{ type: Schema.Types.ObjectId, ref: 'User' }],
    blockedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    blockedAt: Date,
    readState: [{ _id: false, user: { type: Schema.Types.ObjectId, ref: 'User' }, at: Date }],
    lastMessageAt: Date
  },
  { timestamps: true }
);

conversationSchema.index({ participants: 1, lastMessageAt: -1 });
conversationSchema.index({ pairKey: 1 }, { unique: true, partialFilterExpression: { kind: 'direct' } });
conversationSchema.index({ lostFoundItem: 1, status: 1 });

export default model('Conversation', conversationSchema);
