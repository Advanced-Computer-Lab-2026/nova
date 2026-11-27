import mongoose from 'mongoose';
import AcademicTerm from '../models/AcademicTerm.js';
import CourseOffering from '../models/CourseOffering.js';
import StudentSchedule from '../models/StudentSchedule.js';
import Role from '../data/enums/role.enum.js';
import MandatoryCourseRemoval from '../models/MandatoryCourseRemoval.js';
import { advisingStudentQuery } from './advisingStudentLookup.js';
import { buildAcademicHistory, findAcademicRecords, findStudentProfile } from './academicHistoryService.js';
import { buildMandatoryCourseCandidates } from './mandatoryCourseCandidates.js';
import { calculateScheduleCreditHours, getActivatedExtraHours } from './scheduleCreditHoursService.js';

export class EligibleCourseError extends Error { constructor(status, message) { super(message); this.status = status; } }
const majorKey = (major = '') => { const n = String(major).trim().toUpperCase(); return n === 'CS' || n === 'MET' ? 'CSEN' : n; };
export function filterEligibleOfferings({ offerings, term, student, history, approvedRemovalCourseIds = new Set(), scheduledCourseIds = new Set() }) {
  const completed = new Set((history.completed ?? []).map((c) => String(c.courseId)));
  const mandatory = new Set((history.remaining ?? [])
    .filter((c) => ['failed', 'unattended'].includes(c.status) && !approvedRemovalCourseIds.has(String(c.courseId)))
    .map((c) => String(c.courseId)));
  return offerings.filter((o) => o.isPublished && String(o.term?._id ?? o.term) === String(term._id)).filter((o) => {
    const c = o.course;
    if (!c || completed.has(String(c._id)) || mandatory.has(String(c._id)) || scheduledCourseIds.has(String(c._id))) return false;
    if (!(c.offeringSeasons ?? []).includes(term.season)) return false;
    if (!(c.prerequisites ?? []).every((p) => p && completed.has(String(p._id ?? p)))) return false;
    return (o.eligibleGroups ?? []).some((g) => majorKey(g.major) === majorKey(student.student?.major) && Number(g.semester) === Number(student.student?.currentSemester));
  }).map((o) => {
    const c = o.course;
    return { offeringId: String(o._id), courseId: String(c._id), code: c.code, name: c.name, creditHours: c.creditHours, courseType: c.courseType, recommendedSemester: c.recommendedSemester, prerequisites: (c.prerequisites ?? []).map((p) => ({ courseId: String(p._id ?? p), code: p.code ?? null, name: p.name ?? null })) };
  }).sort((a, b) => a.code.localeCompare(b.code));
}
export function optionalCourseBlockReason(missing, remaining, hours, hasCreditData) {
  if (missing.length) return 'Select the mandatory courses offered this term first: ' + missing.map(({ course }) => course.code).join(', ') + '.';
  if (!hasCreditData || !Number.isFinite(remaining) || !Number.isFinite(hours)) return 'Credit-hour information is incomplete.';
  if (hours > remaining) return 'This course exceeds the remaining credit-hour allowance.';
  return null;
}

export async function listEligibilityTerms() { return AcademicTerm.find({}).select('academicYear season startDate endDate').sort({ startDate: -1 }).lean(); }

export function toSlotAvailability(slot) {
  return {
    slotId: String(slot._id),
    type: slot.type,
    groupNumber: slot.groupNumber,
    day: slot.day,
    startTime: slot.startTime,
    endTime: slot.endTime,
    room: slot.room,
    maximumCapacity: slot.maximumCapacity,
    assignedStudentCount: slot.assignedStudentCount ?? 0,
    remainingCapacity: (slot.maximumCapacity ?? 0) - (slot.assignedStudentCount ?? 0)
  };
}

export async function findEligibleCourses({ studentIdentifier, termId, draftId }) {
  if (draftId !== undefined && (typeof draftId !== 'string' || !mongoose.isValidObjectId(draftId))) {
    throw new EligibleCourseError(400, 'A valid draftId is required.');
  }
  if (!mongoose.isValidObjectId(termId)) throw new EligibleCourseError(400, 'A valid termId is required.');
  const term = await AcademicTerm.findById(termId).lean();
  if (!term) throw new EligibleCourseError(404, 'Academic term not found.');
  const query = advisingStudentQuery(String(studentIdentifier ?? '').trim());
  if (!query) throw new EligibleCourseError(400, 'Use the advising student account ID or student ID (for example 61-1001).');
  const student = await findStudentProfile(query);
  if (!student || student.role !== Role.ADVISING_STUDENT) throw new EligibleCourseError(404, 'Advising student not found.');
  const [records, approvedRemovalIds, schedule] = await Promise.all([
    findAcademicRecords(student._id),
    MandatoryCourseRemoval.distinct('course', { student: student._id, status: 'approved' }),
    StudentSchedule.findOne({ student: student._id, term: term._id, ...(draftId ? { _id: draftId, status: 'draft' } : {}) }).populate('courses.course', 'creditHours').lean()
  ]);
  const history = buildAcademicHistory(student, records);
  const offerings = await CourseOffering.find({ term: term._id, isPublished: true }).populate({ path: 'course', select: 'code name creditHours courseType offeringSeasons prerequisites recommendedSemester', populate: { path: 'prerequisites', select: 'code name' } }).lean();
  const scheduledCourseIds = new Set((schedule?.courses ?? []).map((entry) => String(entry.course?._id)));
  const approvedRemovals = new Set(approvedRemovalIds.map(String));
  const courses = filterEligibleOfferings({ offerings, term, student, history, approvedRemovalCourseIds: approvedRemovals, scheduledCourseIds });
  if (draftId) {
    if (!schedule) throw new EligibleCourseError(409, 'The draft is no longer editable.');
    const offered = new Set(offerings.filter(o => o.course).map(o => String(o.course._id)));
    const missing = buildMandatoryCourseCandidates(records, approvedRemovals)
      .filter(({ course }) => offered.has(String(course._id)) && !scheduledCourseIds.has(String(course._id)));
    const selected = schedule.courses.map(entry => entry.course);
    const extra = await getActivatedExtraHours(student._id, term._id);
    const { remaining } = calculateScheduleCreditHours({ courses: selected, student, extra });
    const hasCreditData = selected.every(c => Number.isFinite(c?.creditHours)) && Number.isFinite(student.student?.gpa);
    for (const course of courses) {
      course.blockedReason = optionalCourseBlockReason(missing, remaining, course.creditHours, hasCreditData);
    }
  }
  return { student: { id: String(student._id), studentId: student.student.studentId, fullName: student.fullName }, term: { id: String(term._id), season: term.season, academicYear: term.academicYear }, courses };
}

// Req 75: slot details are exposed only for offerings returned by Req 70 for
// this student and term. Keep eligibility decisions in the existing service.
export async function findEligibleOfferingSlots({ studentIdentifier, termId, offeringId }) {
  if (!mongoose.isValidObjectId(offeringId)) throw new EligibleCourseError(400, 'A valid offeringId is required.');

  const eligibleResult = await findEligibleCourses({ studentIdentifier, termId });
  const eligibleOffering = eligibleResult.courses.find((course) => course.offeringId === String(offeringId));
  if (!eligibleOffering) throw new EligibleCourseError(404, 'Course offering is not available for this student and term.');

  const offering = await CourseOffering.findOne({
    _id: offeringId,
    term: eligibleResult.term.id,
    isPublished: true
  }).populate('course', 'code name').lean();

  if (!offering?.course) throw new EligibleCourseError(404, 'Course offering not found.');

  return {
    student: eligibleResult.student,
    term: eligibleResult.term,
    offering: {
      offeringId: String(offering._id),
      course: {
        courseId: String(offering.course._id),
        code: offering.course.code,
        name: offering.course.name
      },
      slots: (offering.slots ?? []).map(toSlotAvailability)
    }
  };
}
