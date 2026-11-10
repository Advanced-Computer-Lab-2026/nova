import mongoose from 'mongoose';
import { notifyStudentEvent } from '../services/notificationService.js';
import ScheduleActivity from './ScheduleActivity.js';
import User from './User.js';
import { getCurrentActor } from '../services/requestContext.js';

const { Schema, model } = mongoose;

const scheduledCourseSchema = new Schema(
  {
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    offering: { type: Schema.Types.ObjectId, ref: 'CourseOffering', required: true },
    slots: [{ type: Schema.Types.ObjectId }]
  },
  { _id: false }
);

const studentScheduleSchema = new Schema(
  {
    student: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    term: { type: Schema.Types.ObjectId, ref: 'AcademicTerm', required: true },
    sourceTemplate: { type: Schema.Types.ObjectId, ref: 'ScheduleTemplate' },
    groupNumber: { type: String, trim: true },
    status: { type: String, enum: ['draft', 'ready_for_student_review', 'processed'], default: 'draft' },
    scheduleVersion: { type: Number, default: 0, min: 0 },
    reopeningReason: { type: String, trim: true, maxlength: 1000 },
    courses: [scheduledCourseSchema],
    processedAt: Date
  },
  { timestamps: true }
);

studentScheduleSchema.index({ student: 1, term: 1 }, { unique: true });

studentScheduleSchema.pre('save', async function captureWorkflowTransition() {
  if (!this.isNew && this.isModified('status')) {
    const previous = await this.constructor.findById(this._id).select('status').lean();
    this.$locals.previousStatus = previous?.status || null;
  } else this.$locals.previousStatus = null;
  this.$locals.statusChanged = this.isModified('status');
  this.$locals.activityAction = null;
  if (this.$locals.statusChanged && this.status === 'processed' && this.$locals.previousStatus !== 'processed') {
    this.$locals.activityAction = 'processed';
    this.scheduleVersion = (this.scheduleVersion || 0) + 1;
  } else if (this.$locals.statusChanged && this.$locals.previousStatus === 'processed' && this.status === 'draft') {
    if (!this.reopeningReason?.trim()) throw new Error('A reason is required when reopening a processed schedule.');
    this.$locals.activityAction = 'reopened';
  }
  if (this.$locals.activityAction) {
    const actor = getCurrentActor();
    if (!actor) throw new Error('An authenticated staff member is required to process or reopen a schedule.');
    this.$locals.actor = { id: actor._id, fullName: actor.fullName, email: actor.email, role: actor.role };
  }
});

studentScheduleSchema.post('save', async function notifyWorkflowTransition(schedule) {
  if (!schedule.$locals.statusChanged) return;
  const previous = schedule.$locals.previousStatus;
  const current = schedule.status;
  let event = null;
  if (current === 'ready_for_student_review') event = 'schedule_review';
  else if (current === 'processed') event = 'schedule_processed';
  else if (previous === 'processed' && current === 'draft') event = 'schedule_reopened';
  if (!event) return;
  try {
    await notifyStudentEvent({ studentId: schedule.student, event, relatedEntity: { model: 'StudentSchedule', id: schedule._id } });
  } catch (error) {
    console.error('Schedule workflow notification failed:', error.message);
  }
  if (schedule.$locals.activityAction) {
    try {
      const student = await User.findById(schedule.student).select('student.studentId').lean();
      const actor = schedule.$locals.actor;
      if (student?.student?.studentId && actor) await ScheduleActivity.create({
        student: schedule.student,
        studentId: student.student.studentId,
        schedule: schedule._id,
        action: schedule.$locals.activityAction,
        scheduleVersion: schedule.scheduleVersion,
        staffFullName: actor.fullName,
        staffEmail: actor.email,
        staffRole: actor.role,
        occurredAt: new Date(),
        reopeningReason: schedule.$locals.activityAction === 'reopened' ? schedule.reopeningReason : undefined
      });
    } catch (error) { console.error('Schedule activity history could not be recorded:', error.message); }
  }
});

export default model('StudentSchedule', studentScheduleSchema);
