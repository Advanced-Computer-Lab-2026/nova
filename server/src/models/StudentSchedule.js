import mongoose from 'mongoose';
import { notifyStudentEvent } from '../services/notificationService.js';
import ScheduleActivity from './ScheduleActivity.js';
import User from './User.js';
import { getCurrentActor } from '../services/requestContext.js';
import Role from '../data/enums/role.enum.js';

const { Schema, model } = mongoose;
const scheduleStaffRoles = [Role.ADVISOR, Role.COORDINATOR];

const scheduledCourseSchema = new Schema(
  {
    course: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    offering: { type: Schema.Types.ObjectId, ref: 'CourseOffering', required: true },
    slots: [{ type: Schema.Types.ObjectId }],
    // Recorded capacity reservations for assigned slots. Reconciliation backfills
    // existing assignments so removals release capacity exactly once.
    reservedSlots: [{ type: Schema.Types.ObjectId }]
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
    // Req 74: when and by whom an incomplete draft was last saved to continue later.
    draftSavedAt: Date,
    draftSavedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    courses: [scheduledCourseSchema],
    processedAt: Date,
    // Req 60: the bachelor project on this schedule (optional) and whether it is taken in Winter or
    // Spring. On such a schedule every course counts as extra hours (at most 2 core + 2 humanities).
    bachelorProject: {
      season: { type: String, enum: ['winter', 'spring'] },
      addedBy: { type: Schema.Types.ObjectId, ref: 'User' },
      addedAt: Date
    }
  },
  { timestamps: true }
);

studentScheduleSchema.index({ student: 1, term: 1 }, { unique: true });

studentScheduleSchema.pre('save', async function captureWorkflowTransition() {
  const previous = !this.isNew && this.isModified('status')
    ? await this.constructor.findById(this._id).select('status').lean()
    : null;
  this.$locals.previousStatus = previous?.status || null;
  this.$locals.statusChanged = this.isModified('status');
  this.$locals.activityAction = null;
  if (this.$locals.statusChanged && this.status === 'processed' && previous?.status !== 'processed') {
    this.$locals.activityAction = 'processed';
    this.scheduleVersion = (this.scheduleVersion || 0) + 1;
  } else if (this.$locals.statusChanged && previous?.status === 'processed' && this.status === 'draft') {
    if (!this.reopeningReason?.trim()) throw new Error('A reason is required when reopening a processed schedule.');
    this.$locals.activityAction = 'reopened';
  }
  if (this.$locals.activityAction) {
    const actor = getCurrentActor();
    if (!actor || !scheduleStaffRoles.includes(actor.role)) throw new Error('An Advisor or Coordinator must process or reopen a schedule.');
    this.$locals.actor = { id: actor._id, fullName: actor.fullName, email: actor.email, role: actor.role };
  }
});

studentScheduleSchema.post('save', async function recordWorkflowTransition(schedule) {
  if (!schedule.$locals.statusChanged) return;
  const previous = schedule.$locals.previousStatus;
  const event = schedule.status === 'ready_for_student_review' ? 'schedule_review'
    : schedule.status === 'processed' ? 'schedule_processed'
      : previous === 'processed' && schedule.status === 'draft' ? 'schedule_reopened' : null;
  if (event) {
    try { await notifyStudentEvent({ studentId: schedule.student, event, relatedEntity: { model: 'StudentSchedule', id: schedule._id } }); }
    catch (error) { console.error('Schedule workflow notification failed:', error.message); }
  }
  if (!schedule.$locals.activityAction) return;
  try {
    const student = await User.findById(schedule.student).select('student.studentId role').lean();
    const actor = schedule.$locals.actor;
    if (student?.role === 'advising_student' && student.student?.studentId && actor) {
      const activity = { student: schedule.student, studentId: student.student.studentId, schedule: schedule._id, action: schedule.$locals.activityAction, scheduleVersion: schedule.scheduleVersion, staffFullName: actor.fullName, staffEmail: actor.email, staffRole: actor.role, occurredAt: new Date(), reopeningReason: schedule.$locals.activityAction === 'reopened' ? schedule.reopeningReason : undefined };
      const session = schedule.$session();
      if (session) await ScheduleActivity.create([activity], { session });
      else await ScheduleActivity.create(activity);
    }
  } catch (error) { console.error('Schedule activity history could not be recorded:', error.message); }
});

// Capture status transitions made through findOneAndUpdate as well as document.save().
// Schedule controllers use both update styles; without this query hook Req 123 history
// would silently miss processing/reopening actions made through an atomic update.
studentScheduleSchema.pre('findOneAndUpdate', async function prepareWorkflowTransition() {
  const update = this.getUpdate() || {};
  const nextStatus = update.$set?.status ?? update.status;
  if (!nextStatus) return;

  const previous = await this.model.findOne(this.getQuery()).select('student status scheduleVersion').lean();
  if (!previous || previous.status === nextStatus) return;
  const action = nextStatus === 'processed' ? 'processed'
    : previous.status === 'processed' && nextStatus === 'draft' ? 'reopened' : null;
  const event = nextStatus === 'ready_for_student_review' ? 'schedule_review'
    : nextStatus === 'processed' ? 'schedule_processed'
      : action === 'reopened' ? 'schedule_reopened' : null;
  if (!action && !event) return;

  const student = await User.findById(previous.student).select('role student.studentId').lean();
  const actor = getCurrentActor();
  if (student?.role === Role.ADVISING_STUDENT && action && (!actor || !scheduleStaffRoles.includes(actor.role))) {
    throw new Error('An Advisor or Coordinator must process or reopen an advising schedule.');
  }
  const directFields = Object.fromEntries(Object.entries(update).filter(([key]) => !key.startsWith('$')));
  const set = { ...directFields, ...(update.$set || {}), status: nextStatus };
  if (action === 'processed') set.scheduleVersion = (previous.scheduleVersion || 0) + 1;
  if (action === 'reopened' && !String(set.reopeningReason || '').trim()) {
    throw new Error('A reason is required when reopening a processed schedule.');
  }
  const nextUpdate = { ...update, $set: set };
  for (const key of Object.keys(nextUpdate)) if (!key.startsWith('$')) delete nextUpdate[key];
  this.setUpdate(nextUpdate);
  this.setOptions({ returnDocument: 'after', runValidators: true });
  this.$novaWorkflowTransition = {
    studentId: previous.student,
    studentRole: student?.role,
    studentNumber: student?.student?.studentId,
    action,
    event,
    actor: actor ? { id: actor._id, fullName: actor.fullName, email: actor.email, role: actor.role } : null
  };
});

studentScheduleSchema.post('findOneAndUpdate', async function recordAtomicWorkflowTransition(schedule) {
  const transition = this.$novaWorkflowTransition;
  if (!transition || !schedule) return;
  // Normal-student group assignment sends its notification from the coordinator
  // controller so an upsert also notifies; suppress duplicate notices here.
  if (transition.event && !(transition.studentRole === 'normal_student' && transition.event === 'schedule_processed')) {
    try {
      await notifyStudentEvent({ studentId: transition.studentId, event: transition.event, relatedEntity: { model: 'StudentSchedule', id: schedule._id } });
    } catch (error) { console.error('Schedule workflow notification failed:', error.message); }
  }
  if (!transition.action || transition.studentRole !== Role.ADVISING_STUDENT || !transition.actor || !transition.studentNumber) return;
  try {
    const activity = {
      student: transition.studentId,
      studentId: transition.studentNumber,
      schedule: schedule._id,
      action: transition.action,
      scheduleVersion: schedule.scheduleVersion || 0,
      staffFullName: transition.actor.fullName,
      staffEmail: transition.actor.email,
      staffRole: transition.actor.role,
      occurredAt: new Date(),
      reopeningReason: transition.action === 'reopened' ? schedule.reopeningReason : undefined
    };
    const session = this.getOptions().session;
    if (session) await ScheduleActivity.create([activity], { session });
    else await ScheduleActivity.create(activity);
  } catch (error) { console.error('Schedule activity history could not be recorded:', error.message); }
});


export default model('StudentSchedule', studentScheduleSchema);
