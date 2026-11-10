import mongoose from 'mongoose';

const { Schema, model } = mongoose;
const calendarOAuthStateSchema = new Schema({
  nonceHash: { type: String, required: true, unique: true },
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  expiresAt: { type: Date, required: true }
}, { timestamps: true });
calendarOAuthStateSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
export default model('CalendarOAuthState', calendarOAuthStateSchema);
