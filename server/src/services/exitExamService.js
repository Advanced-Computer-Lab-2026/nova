import ExitExamRequest, {
  ExitExamReasonLabel,
  ExitExamStatus,
  ExitExamStatusLabel
} from '../models/ExitExamRequest.js';
import { buildAcademicHistory, findAcademicRecords, SEASON_ORDER } from './academicHistoryService.js';

// Req 108: exit-exam eligibility and request formatting. Nothing here is stored except the
// request itself (created by the controller).

const seasonIndex = (season) => {
  const index = SEASON_ORDER.indexOf(season);
  return index === -1 ? SEASON_ORDER.length : index;
};

// The student's last failed attempt of a course (latest academic year, then season).
function lastFailedAttempt(records, courseId) {
  const attempts = records.flatMap((record) => record.courses
    .filter((attempt) => attempt.status === 'failed' && String(attempt.course?._id ?? attempt.course) === String(courseId))
    .map((attempt) => ({ academicYear: record.academicYear, season: attempt.season ?? null, grade: attempt.grade ?? null })));

  attempts.sort((a, b) => a.academicYear.localeCompare(b.academicYear) || seasonIndex(a.season) - seasonIndex(b.season));
  return attempts.at(-1) ?? null;
}

// "Remaining failed course": a course the student failed and has not passed since. Courses
// passed later are completed, and a course being retaken now is current, so neither counts.
// Not attended courses are not counted. The request is allowed only for exactly one.
export async function getExitExamEligibility(student) {
  const records = await findAcademicRecords(student._id);
  const history = buildAcademicHistory(student, records);
  const failed = history.remaining.filter((course) => course.status === 'failed');

  // reason: 'no_records' | 'no_failed_course' | 'too_many_failed_courses' | 'eligible'
  if (!records.length) {
    return { eligible: false, reason: 'no_records', failedCourseCount: 0, failedCourse: null, message: 'The student has no academic records.' };
  }

  if (failed.length !== 1) {
    return {
      eligible: false,
      reason: failed.length === 0 ? 'no_failed_course' : 'too_many_failed_courses',
      failedCourseCount: failed.length,
      failedCourse: null,
      message: `An exit exam needs exactly one remaining failed course; this student has ${failed.length}.`
    };
  }

  const [course] = failed;
  return {
    eligible: true,
    reason: 'eligible',
    failedCourseCount: 1,
    failedCourse: {
      courseId: String(course.courseId),
      code: course.code,
      name: course.name,
      creditHours: course.creditHours,
      offeringSeasons: course.offeringSeasons ?? [],
      lastFailedAttempt: lastFailedAttempt(records, course.courseId)
    },
    message: null
  };
}

export function findStudentRequests(studentId) {
  return ExitExamRequest.find({ student: studentId })
    .populate('requestedBy', 'fullName email')
    .populate('decision.decidedBy', 'fullName email')
    .sort({ createdAt: -1 })
    .lean();
}

// Req 115: the logged-in advising student's own requests, newest first, with the course's
// current code and name from the catalogue.
export function findOwnRequests(studentId) {
  return ExitExamRequest.find({ student: studentId })
    .populate('course', 'code name')
    .sort({ createdAt: -1 })
    .lean();
}

// Req 115: only what the student needs. The advisor's explanation, the reason type and who
// requested / decided stay internal.
export function formatRequestForStudent(request) {
  const course = request.course && typeof request.course === 'object' && request.course.code ? request.course : null;
  return {
    id: request._id,
    course: {
      code: course?.code ?? request.courseSnapshot?.code ?? null,
      name: course?.name ?? request.courseSnapshot?.name ?? null
    },
    status: request.status,
    statusLabel: ExitExamStatusLabel[request.status] ?? request.status,
    requestedAt: request.createdAt,
    decision: request.decision?.decidedAt
      ? { note: request.decision.note ?? null, decidedAt: request.decision.decidedAt }
      : null
  };
}

export const isOpenRequest = (request) => [ExitExamStatus.PENDING, ExitExamStatus.APPROVED].includes(request.status);

// The request as sent to the client.
export function formatRequest(request) {
  const person = (user) => (user && user.fullName ? { id: user._id, fullName: user.fullName, email: user.email } : null);

  return {
    id: request._id,
    studentId: request.student?._id ?? request.student,
    course: {
      id: request.course?._id ?? request.course,
      code: request.courseSnapshot?.code ?? null,
      name: request.courseSnapshot?.name ?? null,
      creditHours: request.courseSnapshot?.creditHours ?? null
    },
    lastFailedAttempt: request.lastFailedAttempt ?? null,
    reasonType: request.reasonType,
    reasonLabel: ExitExamReasonLabel[request.reasonType] ?? request.reasonType,
    explanation: request.explanation,
    status: request.status,
    statusLabel: ExitExamStatusLabel[request.status] ?? request.status,
    requestedBy: person(request.requestedBy),
    requestedAt: request.createdAt,
    decision: request.decision?.decidedAt
      ? { note: request.decision.note ?? null, decidedBy: person(request.decision.decidedBy), decidedAt: request.decision.decidedAt }
      : null
  };
}
