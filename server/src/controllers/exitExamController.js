import mongoose from 'mongoose';
import Role from '../data/enums/role.enum.js';
import Course from '../models/Course.js';
import ExitExamRequest, {
  exitExamReasonValues,
  ExitExamStatus,
  MAX_EXIT_EXAM_EXPLANATION_LENGTH,
  MIN_EXIT_EXAM_EXPLANATION_LENGTH
} from '../models/ExitExamRequest.js';
import { findStudentProfile } from '../services/academicHistoryService.js';
import { advisingStudentQuery } from '../services/advisingStudentLookup.js';
import {
  findStudentRequests,
  formatRequest,
  getExitExamEligibility,
  isOpenRequest
} from '../services/exitExamService.js';

class ExitExamError extends Error {
  constructor(statusCode, message, errors) {
    super(message);
    this.statusCode = statusCode;
    this.errors = errors;
  }
}

function handleError(error, res, next) {
  if (error instanceof ExitExamError) {
    return res.status(error.statusCode).json({
      message: error.message,
      ...(error.errors ? { errors: error.errors } : {})
    });
  }
  return next(error);
}

// One advising student by account id or student ID (e.g. 61-1002); 400 / 404 otherwise.
async function loadAdvisingStudent(identifier) {
  const query = advisingStudentQuery(String(identifier ?? '').trim());
  if (!query) {
    throw new ExitExamError(400, 'Invalid student identifier. Use the account id or a student ID such as 61-1001.');
  }
  const student = await findStudentProfile(query);
  if (!student) throw new ExitExamError(404, 'Advising student not found');
  return student;
}

// Req 108: an advising student's exit-exam eligibility and requests. Advisors, Coordinators
// and Administrators (the advising-overview viewers) may read it; only an Advisor gets
// canRequest = true, and only when the student is eligible and has no open request.
export async function getStudentExitExams(req, res, next) {
  try {
    const student = await loadAdvisingStudent(req.params.id);
    const [eligibility, requests] = await Promise.all([
      getExitExamEligibility(student),
      findStudentRequests(student._id)
    ]);

    const hasOpenRequest = eligibility.failedCourse
      ? requests.some((request) => isOpenRequest(request) && String(request.course) === eligibility.failedCourse.courseId)
      : false;

    return res.status(200).json({
      student: { id: student._id, fullName: student.fullName, studentId: student.student?.studentId ?? null },
      eligibility,
      requests: requests.map(formatRequest),
      // Only Advisors see the "Request exit exam" button (enabled or with the reason it is not).
      isAdvisor: req.user.role === Role.ADVISOR,
      canRequest: req.user.role === Role.ADVISOR && eligibility.eligible && !hasOpenRequest
    });
  } catch (error) {
    return handleError(error, res, next);
  }
}

// Checks the request body; returns field errors (empty when valid).
function validateBody(body) {
  const errors = {};
  const { studentId, courseId, reasonType } = body;
  const explanation = typeof body.explanation === 'string' ? body.explanation.trim() : '';

  if (typeof studentId !== 'string' || !studentId.trim()) errors.studentId = 'Choose the advising student.';
  if (typeof courseId !== 'string' || !mongoose.isValidObjectId(courseId)) errors.courseId = 'Choose the failed course.';
  if (!exitExamReasonValues.includes(reasonType)) errors.reasonType = 'Choose why the course cannot be placed in the next terms.';
  if (!explanation) {
    errors.explanation = 'Explain why the course cannot be placed in the next Winter, Spring or Summer term.';
  } else if (explanation.length < MIN_EXIT_EXAM_EXPLANATION_LENGTH) {
    errors.explanation = `Write at least ${MIN_EXIT_EXAM_EXPLANATION_LENGTH} characters.`;
  } else if (explanation.length > MAX_EXIT_EXAM_EXPLANATION_LENGTH) {
    errors.explanation = `Write at most ${MAX_EXIT_EXAM_EXPLANATION_LENGTH} characters.`;
  }

  return { errors, explanation };
}

// Req 108: an Advisor requests an exit exam for an advising student with exactly one remaining
// failed course. Eligibility is checked again here; the form is never trusted.
export async function createExitExamRequest(req, res, next) {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const { errors, explanation } = validateBody(body);
    if (Object.keys(errors).length) {
      throw new ExitExamError(400, 'Please correct the highlighted fields.', errors);
    }

    const student = await loadAdvisingStudent(body.studentId);
    const course = await Course.findById(body.courseId).select('code name creditHours').lean();
    if (!course) throw new ExitExamError(404, 'Course not found');

    const eligibility = await getExitExamEligibility(student);
    if (!eligibility.eligible) throw new ExitExamError(409, eligibility.message);
    if (eligibility.failedCourse.courseId !== String(course._id)) {
      throw new ExitExamError(409, `${course.code} is not this student's remaining failed course (${eligibility.failedCourse.code}).`);
    }

    const existing = await ExitExamRequest.findOne({
      student: student._id,
      course: course._id,
      status: { $in: [ExitExamStatus.PENDING, ExitExamStatus.APPROVED] }
    }).lean();
    if (existing) {
      throw new ExitExamError(409, `An exit-exam request for ${course.code} is already ${existing.status}.`);
    }

    const created = await ExitExamRequest.create({
      student: student._id,
      course: course._id,
      courseSnapshot: { code: course.code, name: course.name, creditHours: course.creditHours },
      lastFailedAttempt: eligibility.failedCourse.lastFailedAttempt ?? undefined,
      reasonType: body.reasonType,
      explanation,
      requestedBy: req.user._id
    });

    const saved = await ExitExamRequest.findById(created._id)
      .populate('requestedBy', 'fullName email')
      .lean();

    return res.status(201).json({ request: formatRequest(saved) });
  } catch (error) {
    // Two submits at the same moment: the database index lets only one through.
    if (error?.code === 11000) {
      return res.status(409).json({ message: 'An exit-exam request for this course is already pending or approved.' });
    }
    return handleError(error, res, next);
  }
}
