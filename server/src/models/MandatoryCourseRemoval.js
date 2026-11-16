import mongoose from 'mongoose';
import { notifyCoordinatorEvent } from '../services/notificationService.js';

const { Schema, model } = mongoose;

const mandatoryCourseRemovalSchema = new Schema({
  student: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  course: { type: Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
  status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending', required: true },
  requestedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  reason: { type: String, trim: true, maxlength: 1000 },
  reviewedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  reviewedAt: Date,
  responseNote: { type: String, trim: true, maxlength: 1000 }
}, { timestamps: true });

mandatoryCourseRemovalSchema.index({ student: 1, course: 1, status: 1 });
mandatoryCourseRemovalSchema.index({ student: 1, course: 1 }, { unique: true, partialFilterExpression: { status: 'pending' }, name: 'one_pending_removal_per_course' });

mandatoryCourseRemovalSchema.pre('save', async function detectNewPendingRequest() {
  const previous = this.isNew ? null : await this.constructor.findById(this._id).select('status').lean();
  this.$locals.requiresCoordinatorAction = this.status === 'pending' && previous?.status !== 'pending';
});

mandatoryCourseRemovalSchema.post('save', async function notifyCoordinator(request) {
  if (!request.$locals.requiresCoordinatorAction) return;
  try {
    await request.populate([{ path: 'student', select: 'fullName student.studentId' }, { path: 'course', select: 'code name' }]);
    await notifyCoordinatorEvent({
      studentId: request.student?._id,
      event: 'mandatory_course_removal_pending',
      details: `A request to remove ${request.course?.code || 'a mandatory course'} is awaiting your decision.`,
      relatedEntity: { model: 'MandatoryCourseRemoval', id: request._id }
    });
  } catch (error) {
    console.error('Coordinator request notification failed:', error.message);
  }
});

export default model('MandatoryCourseRemoval', mandatoryCourseRemovalSchema);
