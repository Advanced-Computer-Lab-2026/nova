import mongoose from 'mongoose';

const { Schema, model } = mongoose;

// Feature 5: a saved set of expected grades. Planning only; never touches the academic record.
const gpaScenarioSchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, trim: true, required: true, maxlength: 60 },
    target: { type: Number, min: 0.7, max: 5 },
    grades: [{ _id: false, course: { type: Schema.Types.ObjectId, ref: 'Course', required: true }, grade: { type: String, required: true } }]
  },
  { timestamps: true }
);

export default model('GpaScenario', gpaScenarioSchema);
