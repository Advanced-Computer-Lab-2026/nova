import User from '../models/User.js';
import Notification from '../models/Notification.js';
import StudentSchedule from '../models/StudentSchedule.js';
import AdvisorAssignment from '../models/AdvisorAssignment.js';
import { getWorkflowSummary, pickCurrentSchedule } from '../services/workflowStatusService.js';

function profileFor(user) {
  const isStudent = ['normal_student', 'advising_student'].includes(user.role);
  if (!isStudent) {
    return { id: user._id, fullName: user.fullName, email: user.email, role: user.role, isActive: user.isActive };
  }
  const student = user.student || {};
  const advisor = student.assignedAdvisor;
  return {
    id: user._id, fullName: user.fullName, email: user.email, role: user.role, isActive: user.isActive,
    studentId: student.studentId,
    studentType: user.role === 'normal_student' ? 'Normal Student' : user.role === 'advising_student' ? 'Advising Student' : undefined,
    major: student.major, currentSemester: student.currentSemester, academicStanding: student.academicStanding,
    assignedAdvisor: advisor ? { id: advisor._id, fullName: advisor.fullName, email: advisor.email } : null,
    scheduleStatus: student.scheduleStatus
  };
}

export async function getMyProfile(req, res) {
  const user = await User.findById(req.user._id).populate('student.assignedAdvisor', 'fullName email');
  const schedules = await StudentSchedule.find({ student: user._id })
    .select('student term status updatedAt')
    .populate('term', 'startDate endDate')
    .lean();
  const latestAssignment = await AdvisorAssignment.findOne({ student: user._id })
    .sort({ assignedAt: -1 })
    .select('assignedAt')
    .lean();
  const summary = getWorkflowSummary({
    student: user,
    schedule: pickCurrentSchedule(schedules),
    hasAdvisor: Boolean(user.student?.assignedAdvisor),
    latestAssignmentAt: latestAssignment?.assignedAt
  });
  return res.status(200).json({ profile: { ...profileFor(user), scheduleStatus: summary.workflowStatus, blockingStep: summary.blockingStep, lastUpdatedAt: summary.lastUpdatedAt } });
}

export async function listMyNotifications(req, res) {
  const notifications = await Notification.find({ recipient: req.user._id }).sort({ createdAt: -1 }).limit(100).lean();
  return res.status(200).json({ notifications });
}

export async function markNotificationRead(req, res) {
  const notification = await Notification.findOneAndUpdate({ _id: req.params.id, recipient: req.user._id }, { $set: { isRead: true, readAt: new Date() } }, { new: true });
  if (!notification) return res.status(404).json({ message: 'Notification not found.' });
  return res.status(200).json({ notification });
}
