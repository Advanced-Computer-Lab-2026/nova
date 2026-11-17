import mongoose from 'mongoose';

// Storage of the simulated third-party payment gateway (Reqs 91 and 93). It stands in for the
// gateway's own database, so Nova code reads it only through sandboxGatewayService. It never stores
// card numbers, CVVs or passwords: only the outcome and a masked card brand label.
const { Schema, model } = mongoose;

const schema = new Schema({
  sessionId: { type: String, required: true, unique: true },
  merchantReference: { type: String, required: true },
  description: { type: String, required: true },
  amount: { type: Number, required: true, min: 0 },
  currency: { type: String, default: 'EGP' },
  returnUrl: { type: String, required: true },
  status: { type: String, enum: ['open', 'succeeded', 'failed', 'cancelled', 'expired'], default: 'open' },
  gatewayTransactionId: String,
  cardBrand: String,
  failureMessage: String,
  expiresAt: { type: Date, required: true },
  completedAt: Date
}, { timestamps: true });

export default model('SandboxGatewaySession', schema);
