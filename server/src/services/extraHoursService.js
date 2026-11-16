import mongoose from 'mongoose';
import AcademicTerm from '../models/AcademicTerm.js';
import Course from '../models/Course.js';
import GraduationPlan from '../models/GraduationPlan.js';
import StudentSchedule from '../models/StudentSchedule.js';
import User from '../models/User.js';
import ExtraHoursRequest from '../models/ExtraHoursRequest.js';
import ExitExamRequest from '../models/ExitExamRequest.js';
import { calculateAllowance, isOnProbation } from './advisingOverviewService.js';
import { buildAcademicHistory, findAcademicRecords } from './academicHistoryService.js';
import { advisingStudentQuery } from './advisingStudentLookup.js';
import { ExtraHoursError, quoteExtraHours } from './extraHoursRules.js';

export function objectId(value, label) {
  if (typeof value !== 'string' || !mongoose.isValidObjectId(value)) throw new ExtraHoursError(400, `Invalid ${label}.`);
  return value;
}

// A submitted/unfinished plan is not evidence of graduating within a year. Use a complete,
// accepted plan whose final registered term ends within the next twelve calendar months.
export async function graduationEvidence(student, records, now = new Date()) {
  if (!records.length) return null;
  const plans = await GraduationPlan.find({ student: student._id, status: 'accepted' }).sort({ updatedAt: -1 }).lean();
  const history = buildAcademicHistory(student, records);
  const approvedExitExam = await ExitExamRequest.findApprovedForStudent(student._id);
  const failed = history.remaining.filter(course => course.status === 'failed');
  const exitExamCourse = approvedExitExam && failed.length === 1 && String(approvedExitExam.course) === String(failed[0].courseId)
    ? String(approvedExitExam.course) : null;
  const cutoff = new Date(now);
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() + 1);
  for (const plan of plans) {
    const terms = plan.terms.filter(term => term.courses.length);
    const placed = new Set(terms.flatMap(term => term.courses.map(String)));
    if (!terms.length || history.remaining.some(course => !placed.has(String(course.courseId))
      && !(String(course.courseId) === exitExamCourse && String(plan.exitExamCourse) === exitExamCourse))) continue;
    const registeredTerms = await AcademicTerm.find({ $or: terms.map(({ academicYear, season }) => ({ academicYear, season })) }).lean();
    if (registeredTerms.length !== terms.length) continue;
    const finalDate = new Date(Math.max(...registeredTerms.map(term => new Date(term.endDate).getTime())));
    if (finalDate >= now && finalDate <= cutoff) return `Accepted graduation plan ${plan._id}; final term ends ${finalDate.toISOString().slice(0, 10)}`;
  }
  return null;
}

export async function buildExtraHoursQuote(body, advisorId, { enforceAssignment = true } = {}) {
  const query = advisingStudentQuery(String(body.studentId ?? '').trim());
  if (!query) throw new ExtraHoursError(400, 'Enter a valid advising student ID.');
  const student = await User.findOne(query).lean();
  if (!student || !student.isActive) throw new ExtraHoursError(404, 'Active advising student not found.');
  if (enforceAssignment && String(student.student?.assignedAdvisor) !== String(advisorId)) throw new ExtraHoursError(403, 'You may request extra hours only for your assigned students.');
  objectId(body.termId, 'academic term ID');
  const term = await AcademicTerm.findById(body.termId).lean();
  if (!term || new Date(term.endDate) < new Date()) throw new ExtraHoursError(409, 'Choose an academic term that has not ended.');
  if (!Array.isArray(body.courseIds) || !body.courseIds.length || body.courseIds.length > 40) throw new ExtraHoursError(400, 'Choose 1–40 courses.');
  body.courseIds.forEach(id => objectId(id, 'course ID'));
  if (new Set(body.courseIds).size !== body.courseIds.length) throw new ExtraHoursError(400, 'Do not repeat a course.');
  const [courses, records, schedule] = await Promise.all([
    Course.find({ _id: { $in: body.courseIds } }).lean(),
    findAcademicRecords(student._id),
    StudentSchedule.findOne({ student: student._id, term: term._id }).populate('courses.course', 'creditHours').lean()
  ]);
  if (courses.length !== body.courseIds.length) throw new ExtraHoursError(404, 'One or more selected courses no longer exist.');
  if (!schedule) throw new ExtraHoursError(409, 'Create the student schedule for this term before requesting extra hours.');
  const completed = new Set(records.flatMap(record => record.courses.filter(attempt => attempt.status === 'completed' && attempt.course).map(attempt => String(attempt.course._id))));
  if (courses.some(course => completed.has(String(course._id)))) throw new ExtraHoursError(409, 'A completed course cannot be requested again.');
  if (courses.some(course => !course.offeringSeasons.includes(term.season))) throw new ExtraHoursError(409, 'Every requested course must be offered in the selected term season.');
  const repeatedCourseIds = new Set(records.flatMap(record => record.courses.filter(attempt => ['failed', 'unattended'].includes(attempt.status) && attempt.course).map(attempt => String(attempt.course._id))));
  const evidence = await graduationEvidence(student, records);
  const quote = quoteExtraHours({ courses, repeatedCourseIds, scheduledCourses: schedule.courses.map(item => item.course), requestedHours: body.requestedHours, standardHours: calculateAllowance(student).standardHours, onProbation: isOnProbation(student), graduatingWithinOneYear: Boolean(evidence) });
  quote.eligibility.graduationEvidence = evidence || 'No complete accepted graduation plan ending within one year.';
  quote.eligibility.checkedAt = new Date();
  return { ...quote, student: student._id, studentNumber: student.student.studentId, term: term._id };
}

export const viewPopulation = [
  { path: 'student', select: 'fullName email student.studentId' },
  { path: 'requestedBy', select: 'fullName email' },
  { path: 'decidedBy', select: 'fullName email' },
  { path: 'history.actor', select: 'fullName email role' },
  { path: 'term', select: 'academicYear season' }
];

export function scopeFor(user) {
  if (user.role === 'coordinator') return {};
  if (user.role === 'advisor') return { requestedBy: user._id };
  return { student: user._id };
}

export async function findVisibleRequest(id, user) {
  objectId(id, 'extra-hours request ID');
  const request = await ExtraHoursRequest.findOne({ _id: id, ...scopeFor(user) }).populate(viewPopulation).lean();
  if (!request) throw new ExtraHoursError(404, 'Extra-hours request not found.');
  return request;
}
