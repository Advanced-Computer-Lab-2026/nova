import Notification from '../models/Notification.js';
import Role from '../data/enums/role.enum.js';
import User from '../models/User.js';

export async function createNotification({ recipient, title, message, type, relatedEntity, dedupeKey }) {
  if (!recipient || !title || !message || !type) return null;
  if (dedupeKey) {
    try {
      return await Notification.findOneAndUpdate({ dedupeKey }, { $setOnInsert: { recipient, title, message, type, relatedEntity, dedupeKey } }, { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true });
    } catch (error) {
      if (error.code === 11000) return Notification.findOne({ dedupeKey });
      throw error;
    }
  }
  return Notification.create({ recipient, title, message, type, relatedEntity });
}

export const studentEventCopy = {
  normal_student: {
    group_swap_open: ['A group swap request is available', 'A student has opened a schedule swap that may match your schedule.'],
    group_swap_completed: ['Schedule swap completed', 'Your group-based schedule swap has been completed.'],
    schedule_processed: ['Your schedule is processed', 'Your schedule has been processed.'],
    schedule_reopened: ['Your schedule was reopened', 'Your schedule was reopened for updates.']
  },
  advising_student: {
    schedule_review: ['Your schedule is ready to review', 'Your Advisor or Coordinator marked your schedule ready for student review.'],
    slot_change_decision: ['Slot-change request updated', 'A decision has been made on your slot-change request.'],
    schedule_processed: ['Your schedule is processed', 'Your advising schedule has been processed.'],
    schedule_reopened: ['Your schedule was reopened', 'Your processed schedule was reopened for updates.'],
    extra_hours_decision: ['Extra-hours request updated', 'A decision has been made on your extra-hours request.'],
    payment: ['Payment update', 'Your extra-hours payment status has changed.'],
    deferred_charge: ['Deferred charge confirmed', 'Your approved amount was added to your next university installment.'],
    refund: ['Refund issued', 'A refund was credited to your wallet.'],
    graduation_plan_decision: ['Graduation plan updated', 'A decision has been made on your graduation plan.'],
    exit_exam_decision: ['Exit-exam request updated', 'A decision has been made on your exit-exam request.']
  }
};

export async function notifyStudentEvent({ studentId, event, relatedEntity, dedupeKey }) {
  const student = await User.findById(studentId).select('role fullName');
  if (!student || ![Role.NORMAL_STUDENT, Role.ADVISING_STUDENT].includes(student.role)) return null;
  const copy = studentEventCopy[student.role]?.[event];
  if (!copy) return null;
  return createNotification({ recipient: student._id, title: copy[0], message: copy[1], type: event, relatedEntity, dedupeKey });
}

export async function notifyAssignedAdvisor({ studentId, event, relatedEntity }) {
  const student = await User.findById(studentId).select('fullName student.assignedAdvisor');
  const advisorId = student?.student?.assignedAdvisor;
  if (!advisorId) return null;
  const copy = event === 'slot_change_submitted'
    ? ['Slot-change request submitted', `${student.fullName} submitted a slot-change request for your review.`]
    : event === 'slot_change_withdrawn'
      ? ['Slot-change request withdrawn', `${student.fullName} withdrew a slot-change request.`]
      : ['Advising student assigned', `${student.fullName} has been assigned to you.`];
  return createNotification({ recipient: advisorId, title: copy[0], message: copy[1], type: event, relatedEntity });
}

export async function notifyCoordinators({ title, message, type, relatedEntity }) {
  const coordinators = await User.find({ role: Role.COORDINATOR, isActive: true }).select('_id');
  return Promise.all(coordinators.map(coordinator => createNotification({ recipient: coordinator._id, title, message, type, relatedEntity })));
}
