import mongoose from 'mongoose';

const { Schema, model } = mongoose;

const walletTransactionSchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: { type: String, enum: ['credit', 'debit'], required: true },
    amount: { type: Number, required: true, min: 0 },
    balanceAfter: { type: Number, required: true, min: 0 },
    description: { type: String, required: true, trim: true },
    relatedEntity: {
      model: String,
      id: Schema.Types.ObjectId
    }
  },
  { timestamps: true }
);

walletTransactionSchema.index({ student: 1, createdAt: -1 });

export default model('WalletTransaction', walletTransactionSchema);
