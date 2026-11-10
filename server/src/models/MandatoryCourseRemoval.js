import mongoose from 'mongoose';
import { notifyCoordinators } from '../services/notificationService.js';

const { Schema, model } = mongoose;

const mandatoryCourseRemovalSchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
    status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending', required: true },
    requestedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    responseNote: { type: String, trim: true, maxlength: 1000 }
  },
  { timestamps: true }
);

mandatoryCourseRemovalSchema.index({ student: 1, course: 1, status: 1 });

mandatoryCourseRemovalSchema.pre('save', async function capturePendingRequest() {
  const previous = this.isNew ? null : await this.constructor.findById(this._id).select('status').lean();
  this.$locals.requiresCoordinatorAction = this.status === 'pending' && previous?.status !== 'pending';
});

mandatoryCourseRemovalSchema.post('save', async function notifyCoordinatorOfPendingRequest(request) {
  if (!request.$locals.requiresCoordinatorAction) return;
  try {
    const student = await request.populate({ path: 'student', select: 'fullName student.studentId' });
    const course = await request.populate({ path: 'course', select: 'code name' });
    await notifyCoordinators({
      title: 'Mandatory-course removal needs review',
      message: `${student.student?.fullName || 'An advising student'} submitted a request to remove ${course.course?.code || 'a mandatory course'} from the mandatory-course list.`,
      type: 'mandatory_course_removal_pending',
      relatedEntity: { model: 'MandatoryCourseRemoval', id: request._id }
    });
  } catch (error) { console.error('Coordinator request notification failed:', error.message); }
});

export default model('MandatoryCourseRemoval', mandatoryCourseRemovalSchema);
