import mongoose from 'mongoose';

const { Schema, model } = mongoose;

const slotSchema = new Schema(
  {
    type: { type: String, enum: ['lecture', 'tutorial', 'lab'], required: true },
    groupNumber: { type: String, required: true, trim: true },
    day: { type: String, required: true, trim: true },
    startTime: { type: String, required: true, trim: true },
    endTime: { type: String, required: true, trim: true },
    room: { type: String, required: true, trim: true },
    maximumCapacity: { type: Number, required: true, min: 0 },
    assignedStudentCount: { type: Number, default: 0, min: 0 }
  },
{ _id: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

slotSchema.virtual('remainingCapacity').get(function remainingCapacity() {
  return this.maximumCapacity - this.assignedStudentCount;
});

const courseOfferingSchema = new Schema(
  {
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    term: { type: Schema.Types.ObjectId, ref: 'AcademicTerm', required: true },
    instructors: [{ type: String, trim: true }],
    eligibleGroups: [{ major: String, semester: { type: Number, min: 1 } }],
    isPublished: { type: Boolean, default: false },
    slots: [slotSchema]
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

courseOfferingSchema.index({ course: 1, term: 1 }, { unique: true });

export default model('CourseOffering', courseOfferingSchema);
