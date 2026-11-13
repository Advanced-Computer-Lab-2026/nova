import mongoose from 'mongoose';
import AcademicTerm from '../models/AcademicTerm.js';
import Course from '../models/Course.js';
import ExitExamRequest from '../models/ExitExamRequest.js';
import Role from '../data/enums/role.enum.js';
import { advisingStudentQuery } from './advisingStudentLookup.js';
import { buildAcademicHistory, findAcademicRecords, findStudentProfile } from './academicHistoryService.js';
import { calculateAllowance } from './advisingOverviewService.js';

// Graduation-plan rules (reqs 103-107). Every check lives here so create, update, save-draft,
// submit and the live check in the planner all apply exactly the same rules.

export class GraduationPlanError extends Error {
  constructor(status, message, extra = {}) {
    super(message);
    this.status = status;
    Object.assign(this, extra);
  }
}

export const SEASON_ORDER = ['winter', 'spring', 'summer'];
// How many upcoming terms the Advisor can place courses in (two academic years).
const UPCOMING_TERM_COUNT = 6;

// The student's standard credit-hour limit per term is the system-calculated allowance of
// req 59 (Member 6's advisingOverviewService): 34 hours for semesters 3-4, 30 for 5-6, 28 for 7
// and 24 from 8 onward, 25% fewer (rounded up) on probation. Semesters 1-2 have no allowance
// (first-year students follow the fixed curriculum load), so no per-term limit is applied then.
// A "separately approved" higher limit (extra hours, reqs 83-87) is not built yet.
export function creditHourLimitFor(student) {
  const allowance = calculateAllowance(student);
  return {
    hours: allowance.allowedHours ?? null,
    standardHours: allowance.standardHours ?? null,
    onProbation: allowance.reducedForProbation === true,
    note: allowance.note ?? null
  };
}

const termKey = (academicYear, season) => `${academicYear}|${season}`;
const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);
export const planTermLabel = (term) => `${capitalize(term.season)} ${term.academicYear}`;

function nextTerm({ academicYear, season }) {
  const index = SEASON_ORDER.indexOf(season);
  if (index < SEASON_ORDER.length - 1) return { academicYear, season: SEASON_ORDER[index + 1] };
  const start = Number(academicYear.slice(0, 4)) + 1;
  return { academicYear: `${start}/${start + 1}`, season: 'winter' };
}

// The term running today (or the latest one that has started); courses are planned from the
// term after it. Falls back to the calendar when no term exists yet.
async function findCurrentTerm(today = new Date()) {
  const started = await AcademicTerm.findOne({ startDate: { $lte: today } }).sort({ startDate: -1 }).lean();
  if (started) return { academicYear: started.academicYear, season: started.season };
  const year = today.getUTCMonth() >= 8 ? today.getUTCFullYear() : today.getUTCFullYear() - 1;
  return { academicYear: `${year}/${year + 1}`, season: 'winter' };
}

// The next Winter, Spring and Summer terms, in order.
export async function listUpcomingTerms(today = new Date()) {
  const terms = [];
  let term = await findCurrentTerm(today);
  for (let i = 0; i < UPCOMING_TERM_COUNT; i += 1) {
    term = nextTerm(term);
    terms.push({ ...term, key: termKey(term.academicYear, term.season), label: planTermLabel(term) });
  }
  return terms;
}

// Loads everything needed to plan or check a plan for one advising student.
export async function loadPlanningContext(studentIdentifier) {
  const query = advisingStudentQuery(String(studentIdentifier ?? '').trim());
  if (!query) throw new GraduationPlanError(400, 'Use the advising student account ID or student ID (for example 61-1001).');

  const student = await findStudentProfile(query);
  if (!student || student.role !== Role.ADVISING_STUDENT) throw new GraduationPlanError(404, 'Advising student not found.');

  const records = await findAcademicRecords(student._id);
  const history = buildAcademicHistory(student, records);
  const statusById = new Map();
  history.completed.forEach((course) => statusById.set(String(course.courseId), 'completed'));
  history.current.forEach((course) => statusById.set(String(course.courseId), 'current'));
  history.remaining.forEach((course) => statusById.set(String(course.courseId), 'remaining'));

  const remaining = history.remaining.map((course) => ({
    courseId: String(course.courseId),
    code: course.code,
    name: course.name,
    creditHours: course.creditHours,
    offeringSeasons: course.offeringSeasons ?? [],
    recommendedSemester: course.recommendedSemester,
    // failed / unattended / not_taken
    status: course.status,
    prerequisites: (course.prerequisites ?? []).map((prerequisite) => ({
      courseId: String(prerequisite.courseId),
      code: prerequisite.code,
      name: prerequisite.name,
      status: statusById.get(String(prerequisite.courseId)) ?? 'not_in_record'
    }))
  }));

  // Req 103/107: an approved exit exam (reqs 108/109) may replace the student's single remaining
  // failed course. It only counts when that course is still the one and only failed course.
  const approvedExitExam = await ExitExamRequest.findApprovedForStudent(student._id);
  const failedRemaining = remaining.filter((course) => course.status === 'failed');
  const exitExamCourse = approvedExitExam && failedRemaining.length === 1
    && failedRemaining[0].courseId === String(approvedExitExam.course)
    ? { courseId: failedRemaining[0].courseId, code: failedRemaining[0].code, name: failedRemaining[0].name }
    : null;

  return {
    student,
    studentSummary: {
      id: String(student._id),
      studentId: student.student?.studentId ?? null,
      fullName: student.fullName,
      email: student.email,
      major: student.student?.major ?? null,
      currentSemester: student.student?.currentSemester ?? null,
      gpa: student.student?.gpa ?? null,
      advisor: history.student.advisor
    },
    creditHourLimit: creditHourLimitFor(student),
    remaining,
    upcomingTerms: await listUpcomingTerms(),
    exitExamCourse
  };
}

// Checks the shape of `terms` from a request: [{ academicYear, season, courses: [courseId] }].
// Returns cleaned terms (empty terms dropped) or throws a 400 error.
export function normalizePlanTerms(terms) {
  if (terms === undefined) return [];
  if (!Array.isArray(terms)) throw new GraduationPlanError(400, 'terms must be an array of { academicYear, season, courses }.');
  return terms.map((term, index) => {
    if (!term || typeof term !== 'object') throw new GraduationPlanError(400, `terms[${index}] must be an object.`);
    if (typeof term.academicYear !== 'string' || !SEASON_ORDER.includes(term.season)) {
      throw new GraduationPlanError(400, `terms[${index}] needs an academicYear and a season (winter, spring or summer).`);
    }
    if (!Array.isArray(term.courses) || term.courses.some((id) => !mongoose.isValidObjectId(id))) {
      throw new GraduationPlanError(400, `terms[${index}].courses must be a list of course IDs.`);
    }
    return { academicYear: term.academicYear.trim(), season: term.season, courses: term.courses.map(String) };
  }).filter((term) => term.courses.length > 0);
}

// Applies every rule to a plan. Returns { issues, complete, termTotals }:
//   issues   - problems that must be fixed; each has a code and a readable message.
//   complete - true when every remaining course is placed (or covered by an approved exit exam).
// `requireComplete` adds an issue for each unplaced course (used when creating and submitting).
export function checkPlan(context, terms, { requireComplete = false } = {}) {
  const issues = [];
  const remainingById = new Map(context.remaining.map((course) => [course.courseId, course]));
  const upcoming = context.upcomingTerms;
  const upcomingIndex = new Map(upcoming.map((term, index) => [term.key, index]));
  const placedIn = new Map(); // courseId -> index of the upcoming term
  const seenTerms = new Set();
  const termTotals = [];

  terms.forEach((term) => {
    const key = termKey(term.academicYear, term.season);
    const label = planTermLabel(term);
    if (!upcomingIndex.has(key)) {
      issues.push({ code: 'invalid_term', message: `${label} is not one of the next Winter, Spring or Summer terms.` });
      return;
    }
    if (seenTerms.has(key)) {
      issues.push({ code: 'duplicate_term', message: `${label} appears more than once.` });
      return;
    }
    seenTerms.add(key);
    let hours = 0;

    term.courses.forEach((courseId) => {
      const course = remainingById.get(courseId);
      if (!course) {
        issues.push({ code: 'not_remaining', message: `A course in ${label} is not one of the student's remaining courses.` });
        return;
      }
      if (placedIn.has(courseId)) {
        issues.push({ code: 'duplicate_course', courseId, message: `${course.code} is placed in more than one term.` });
        return;
      }
      placedIn.set(courseId, upcomingIndex.get(key));
      hours += course.creditHours ?? 0;
      if (!course.offeringSeasons.includes(term.season)) {
        issues.push({ code: 'season', courseId, termKey: key, message: `${course.code} is not offered in ${term.season}; it is offered in ${course.offeringSeasons.join(', ') || 'no season'}.` });
      }
    });

    termTotals.push({ key, label, hours, limit: context.creditHourLimit.hours });
    if (context.creditHourLimit.hours !== null && hours > context.creditHourLimit.hours) {
      issues.push({ code: 'credit_limit', termKey: key, message: `${label} has ${hours} credit hours; the limit is ${context.creditHourLimit.hours}.` });
    }
  });

  // Prerequisite order: every prerequisite must be completed, currently taken, or placed in an
  // earlier term of the plan. Prerequisites outside the student's records are not checked here.
  placedIn.forEach((termIndex, courseId) => {
    const course = remainingById.get(courseId);
    course.prerequisites.forEach((prerequisite) => {
      if (prerequisite.status !== 'remaining') return;
      const prerequisiteTerm = placedIn.get(prerequisite.courseId);
      if (prerequisiteTerm === undefined) {
        issues.push({ code: 'prerequisite', courseId, message: `${course.code} needs ${prerequisite.code} first, but ${prerequisite.code} is not placed in an earlier term.` });
      } else if (prerequisiteTerm >= termIndex) {
        issues.push({ code: 'prerequisite', courseId, message: `${course.code} must come after its prerequisite ${prerequisite.code} (${upcoming[prerequisiteTerm].label}).` });
      }
    });
  });

  // Every remaining course must be placed in a term, except the single failed course covered
  // by an approved exit exam (reqs 108/109), which may be left unassigned.
  const exitExamId = context.exitExamCourse?.courseId;
  const unplaced = context.remaining.filter((course) => !placedIn.has(course.courseId) && course.courseId !== exitExamId);
  const complete = unplaced.length === 0;
  if (requireComplete) {
    unplaced.forEach((course) => {
      issues.push({ code: 'unassigned', courseId: course.courseId, message: `${course.code} is not assigned to a term.` });
    });
  }

  return {
    issues,
    complete,
    unplacedCount: unplaced.length,
    placedCount: placedIn.size,
    // True when the plan relies on the approved exit exam instead of placing that course.
    usesExitExam: Boolean(exitExamId && !placedIn.has(exitExamId)),
    termTotals: upcoming
      .map((term) => termTotals.find((total) => total.key === term.key) ?? { key: term.key, label: term.label, hours: 0, limit: context.creditHourLimit.hours })
  };
}

// Stores terms in upcoming-term order.
export function orderTerms(context, terms) {
  const order = new Map(context.upcomingTerms.map((term, index) => [term.key, index]));
  return [...terms].sort((a, b) => (order.get(termKey(a.academicYear, a.season)) ?? 99) - (order.get(termKey(b.academicYear, b.season)) ?? 99));
}

// Plan JSON for the client, with course details filled in.
export async function presentPlan(plan) {
  const courseIds = [...new Set(plan.terms.flatMap((term) => term.courses.map(String)).concat(plan.exitExamCourse ? [String(plan.exitExamCourse)] : []))];
  const courses = await Course.find({ _id: { $in: courseIds } }).select('code name creditHours').lean();
  const courseById = new Map(courses.map((course) => [String(course._id), course]));
  const describe = (id) => {
    const course = courseById.get(String(id));
    return course ? { courseId: String(course._id), code: course.code, name: course.name, creditHours: course.creditHours } : { courseId: String(id), code: 'Removed course', name: '', creditHours: 0 };
  };

  const student = plan.student && typeof plan.student === 'object' && plan.student.fullName ? plan.student : null;
  const advisor = plan.advisor && typeof plan.advisor === 'object' && plan.advisor.fullName ? plan.advisor : null;

  return {
    id: String(plan._id),
    status: plan.status,
    student: student
      ? { id: String(student._id), fullName: student.fullName, email: student.email, studentId: student.student?.studentId ?? null, major: student.student?.major ?? null }
      : { id: String(plan.student) },
    advisor: advisor ? { id: String(advisor._id), fullName: advisor.fullName, email: advisor.email } : { id: String(plan.advisor) },
    terms: plan.terms.map((term) => {
      const termCourses = term.courses.map(describe);
      return {
        academicYear: term.academicYear,
        season: term.season,
        label: planTermLabel(term),
        courses: termCourses,
        creditHours: termCourses.reduce((total, course) => total + (course.creditHours ?? 0), 0)
      };
    }),
    exitExamCourse: plan.exitExamCourse ? describe(plan.exitExamCourse) : null,
    creditHourLimit: plan.creditHourLimit ?? null,
    submittedAt: plan.submittedAt ?? null,
    decisions: (plan.decisions ?? []).map((decision) => ({ decision: decision.decision, note: decision.note ?? '', decidedAt: decision.decidedAt })),
    createdAt: plan.createdAt,
    updatedAt: plan.updatedAt
  };
}
