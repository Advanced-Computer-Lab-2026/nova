import mongoose from 'mongoose';

const { Schema, model } = mongoose;
const revokedTokenSchema = new Schema({
  tokenHash: { type: String, required: true, unique: true },
  expiresAt: { type: Date, required: true }
}, { timestamps: true });

revokedTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export default model('RevokedToken', revokedTokenSchema);
