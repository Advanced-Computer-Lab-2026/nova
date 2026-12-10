import mongoose from 'mongoose';

const { Schema, model } = mongoose;

// Feature 4: an item a student found on campus. Only approved, unexpired, unreturned items are
// public; an approved listing expires one month after approval.
const lostFoundItemSchema = new Schema(
  {
    finder: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    description: { type: String, trim: true, required: true, maxlength: 600 },
    location: { type: String, trim: true, required: true, maxlength: 160 },
    photo: {
      storedName: { type: String, required: true },
      originalName: String,
      mimeType: String,
      size: Number
    },
    status: { type: String, enum: ['pending', 'approved', 'rejected', 'returned', 'expired'], default: 'pending' },
    rejectionReason: { type: String, trim: true, maxlength: 500 },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: Date,
    approvedAt: Date,
    expiresAt: Date,
    returnedAt: Date
  },
  { timestamps: true }
);

lostFoundItemSchema.index({ status: 1, expiresAt: 1 });
lostFoundItemSchema.index({ finder: 1, createdAt: -1 });

export default model('LostFoundItem', lostFoundItemSchema);
