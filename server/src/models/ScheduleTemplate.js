import mongoose from 'mongoose';

const { Schema, model } = mongoose;

const templateCourseSchema = new Schema(
  {
    offering: { type: Schema.Types.ObjectId, ref: 'CourseOffering', required: true },
    selectedSlots: [{ type: Schema.Types.ObjectId }]
  },
  { _id: false }
);

const scheduleTemplateSchema = new Schema(
  {
    term: { type: Schema.Types.ObjectId, ref: 'AcademicTerm', required: true },
    major: { type: String, required: true, trim: true },
    semester: { type: Number, required: true, min: 1 },
    groupNumber: { type: String, required: true, trim: true },
    courses: [templateCourseSchema]
  },
  { timestamps: true }
);

scheduleTemplateSchema.index({ term: 1, major: 1, semester: 1, groupNumber: 1 }, { unique: true });

export default model('ScheduleTemplate', scheduleTemplateSchema);
