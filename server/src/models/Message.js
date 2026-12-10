import mongoose from 'mongoose';

const { Schema, model } = mongoose;

const attachmentSchema = new Schema(
  {
    kind: { type: String, enum: ['image', 'document'], required: true },
    storedName: { type: String, required: true },
    originalName: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true }
  },
  { _id: true }
);

// Feature 1: one message. Deleting keeps the document (so the notice can stay in the message's
// place) but removes its text and attachments.
const messageSchema = new Schema(
  {
    conversation: { type: Schema.Types.ObjectId, ref: 'Conversation', required: true },
    sender: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    text: { type: String, trim: true, maxlength: 4000, default: '' },
    attachments: [attachmentSchema],
    deletedAt: Date,
    deletedBy: { type: Schema.Types.ObjectId, ref: 'User' }
  },
  { timestamps: true }
);

messageSchema.index({ conversation: 1, createdAt: 1 });

export default model('Message', messageSchema);
