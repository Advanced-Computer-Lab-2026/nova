import mongoose from 'mongoose';

const { Schema, model } = mongoose;

const courseSchema = new Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    name: { type: String, required: true, trim: true },
    creditHours: { type: Number, required: true, min: 0 },
    courseType: { type: String, enum: ['core', 'elective', 'huma'], required: true },
    facultyOrMajor: { type: String, required: true, trim: true },
    recommendedSemester: { type: Number, required: true, min: 1 },
    offeringSeasons: [{ type: String, enum: ['winter', 'spring', 'summer'] }],
    prerequisites: [{ type: Schema.Types.ObjectId, ref: 'Course' }]
  },
  { timestamps: true }
);

export default model('Course', courseSchema);
