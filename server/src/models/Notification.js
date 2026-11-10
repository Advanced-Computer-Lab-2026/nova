import mongoose from 'mongoose';

const { Schema, model } = mongoose;

const notificationSchema = new Schema(
  {
    recipient: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    title: { type: String, required: true, trim: true },
    message: { type: String, required: true, trim: true },
    type: { type: String, required: true, trim: true },
    dedupeKey: { type: String, trim: true, sparse: true, unique: true },
    isRead: { type: Boolean, default: false },
    readAt: Date,
    relatedEntity: {
      model: String,
      id: Schema.Types.ObjectId
    }
  },
  { timestamps: true }
);

notificationSchema.index({ recipient: 1, isRead: 1, createdAt: -1 });

export default model('Notification', notificationSchema);
