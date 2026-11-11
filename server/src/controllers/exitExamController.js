import mongoose from 'mongoose';
import Role from '../data/enums/role.enum.js';
import Course from '../models/Course.js';
import User from '../models/User.js';
import ExitExamRequest, {
  exitExamReasonValues,
  ExitExamStatus,
  ExitExamStatusLabel,
  MAX_EXIT_EXAM_EXPLANATION_LENGTH,
  MAX_EXIT_EXAM_NOTE_LENGTH,
  MIN_EXIT_EXAM_EXPLANATION_LENGTH
} from '../models/ExitExamRequest.js';
import { findStudentProfile } from '../services/academicHistoryService.js';
import { advisingStudentQuery } from '../services/advisingStudentLookup.js';
import {
  findOwnRequests,
  findStudentRequests,
  formatRequest,
  formatRequestForStudent,
  getExitExamEligibility,
  isOpenRequest
} from '../services/exitExamService.js';
import { notifyCoordinatorEvent, notifyStudentEvent } from '../services/notificationService.js';

// Req 109: the Coordinator's response note (required for approve and reject).
export const MIN_EXIT_EXAM_NOTE_LENGTH = 3;
const DECISIONS = [ExitExamStatus.APPROVED, ExitExamStatus.REJECTED];
const LIST_STATUSES = ['pending', 'approved', 'rejected', 'all'];
const LIST_LIMIT = 100;

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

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

// Loads one request with the people shown in the views.
const findRequestForView = (id) => ExitExamRequest.findById(id)
  .populate('student', 'fullName student.studentId')
  .populate('requestedBy', 'fullName email')
  .populate('decision.decidedBy', 'fullName email')
  .lean();

// The request as sent to the client, with the student's name and ID (list and decision views).
function formatWithStudent(request) {
  return {
    ...formatRequest(request),
    student: request.student?.fullName
      ? { id: request.student._id, fullName: request.student.fullName, studentId: request.student.student?.studentId ?? null }
      : null
  };
}

// "This request was already approved by Hany Mostafa on 12 Nov 2026."
function alreadyDecidedMessage(request) {
  const by = request.decision?.decidedBy?.fullName ? ` by ${request.decision.decidedBy.fullName}` : '';
  const on = request.decision?.decidedAt ? ` on ${dateFormat.format(new Date(request.decision.decidedAt))}` : '';
  return `This request was already ${request.status}${by}${on}. A decision is final.`;
}

// Req 108: an advising student's exit-exam eligibility and requests. Advisors, Coordinators
// and Administrators (the advising-overview viewers) may read it; only an Advisor gets
// canRequest = true, and only when the student is eligible and has no open request.
// Req 109: isCoordinator tells the overview to show the decision form on a pending request.
export async function getStudentExitExams(req, res, next) {
  try {
    const student = await loadAdvisingStudent(req.params.id);
    const [eligibility, requests] = await Promise.all([
      getExitExamEligibility(student),
      findStudentRequests(student._id)
    ]);

    const forFailedCourse = (request) =>
      Boolean(eligibility.failedCourse) && String(request.course) === eligibility.failedCourse.courseId;
    const hasOpenRequest = requests.some((request) => forFailedCourse(request) && isOpenRequest(request));
    // Req 109: after a rejection the course must be placed in a valid term; no new request.
    const wasRejected = requests.some((request) => forFailedCourse(request) && request.status === ExitExamStatus.REJECTED);

    return res.status(200).json({
      student: { id: student._id, fullName: student.fullName, studentId: student.student?.studentId ?? null },
      eligibility,
      requests: requests.map(formatRequest),
      // Only Advisors see the "Request exit exam" button (enabled or with the reason it is not).
      isAdvisor: req.user.role === Role.ADVISOR,
      isCoordinator: req.user.role === Role.COORDINATOR,
      canRequest: req.user.role === Role.ADVISOR && eligibility.eligible && !hasOpenRequest && !wasRejected
    });
  } catch (error) {
    return handleError(error, res, next);
  }
}

// Req 115: the logged-in advising student's own exit-exam requests (status and Coordinator
// response). The student comes from the login token, never from the URL.
export async function getMyExitExams(req, res, next) {
  try {
    const requests = await findOwnRequests(req.user._id);
    return res.status(200).json({ requests: requests.map(formatRequestForStudent) });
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

    // Req 109: a rejection is final for this student and course; the advisor must place the
    // course in a valid term in the graduation plan instead of requesting again.
    const rejected = await ExitExamRequest.exists({
      student: student._id,
      course: course._id,
      status: ExitExamStatus.REJECTED
    });
    if (rejected) {
      throw new ExitExamError(409, `The exit exam for ${course.code} was rejected. Place the course in a valid term in the graduation plan.`);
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

    // Tell the Coordinators a decision is needed (event defined by Member 1). A failed
    // notification never undoes the saved request.
    try {
      await notifyCoordinatorEvent({
        studentId: student._id,
        event: 'exit_exam_pending',
        relatedEntity: { model: 'ExitExamRequest', id: created._id },
        details: `exit-exam request for ${course.code} is awaiting your decision.`
      });
    } catch (notificationError) {
      console.error('Exit-exam pending notification failed:', notificationError.message);
    }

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

// Req 109: the Coordinator's list of exit-exam requests. ?status=pending (default) | approved |
// rejected | all, ?search= student name / ID / email or course code. Pending first (oldest
// waiting first), then decided ones (newest first). At most 100, with the total and per-status counts.
export async function listExitExamRequests(req, res, next) {
  try {
    const status = String(req.query.status ?? 'pending').trim().toLowerCase();
    if (!LIST_STATUSES.includes(status)) {
      throw new ExitExamError(400, `Invalid status. Use one of: ${LIST_STATUSES.join(', ')}.`);
    }

    const match = {};
    const search = String(req.query.search ?? '').trim().slice(0, 100);
    if (search) {
      const pattern = new RegExp(escapeRegex(search), 'i');
      const students = await User.find({
        role: Role.ADVISING_STUDENT,
        $or: [{ fullName: pattern }, { email: pattern }, { 'student.studentId': pattern }]
      }).select('_id').lean();
      match.$or = [{ student: { $in: students.map((s) => s._id) } }, { 'courseSnapshot.code': pattern }];
    }

    const filtered = status === 'all' ? match : { ...match, status };
    const [rows, total, countRows] = await Promise.all([
      ExitExamRequest.aggregate([
        { $match: filtered },
        {
          $addFields: {
            _group: { $cond: [{ $eq: ['$status', ExitExamStatus.PENDING] }, 0, 1] },
            _time: {
              $cond: [
                { $eq: ['$status', ExitExamStatus.PENDING] },
                { $toLong: '$createdAt' },
                { $multiply: [{ $toLong: '$createdAt' }, -1] }
              ]
            }
          }
        },
        { $sort: { _group: 1, _time: 1 } },
        { $limit: LIST_LIMIT },
        { $project: { _group: 0, _time: 0 } }
      ]),
      ExitExamRequest.countDocuments(filtered),
      ExitExamRequest.aggregate([{ $match: match }, { $group: { _id: '$status', count: { $sum: 1 } } }])
    ]);

    const requests = await ExitExamRequest.populate(rows, [
      { path: 'student', select: 'fullName student.studentId' },
      { path: 'requestedBy', select: 'fullName email' },
      { path: 'decision.decidedBy', select: 'fullName email' }
    ]);

    const counts = { pending: 0, approved: 0, rejected: 0 };
    countRows.forEach((row) => { if (row._id in counts) counts[row._id] = row.count; });

    return res.status(200).json({
      status,
      total,
      limit: LIST_LIMIT,
      counts: { ...counts, all: counts.pending + counts.approved + counts.rejected },
      requests: requests.map(formatWithStudent)
    });
  } catch (error) {
    return handleError(error, res, next);
  }
}

// Req 109: a Coordinator approves or rejects a pending request with a response note. The update
// only matches a request that is still pending, so two Coordinators cannot both decide it.
export async function decideExitExamRequest(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) throw new ExitExamError(400, 'Invalid exit-exam request id.');

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const decision = typeof body.decision === 'string' ? body.decision.trim().toLowerCase() : '';
    const note = typeof body.note === 'string' ? body.note.trim() : '';
    const errors = {};
    if (!DECISIONS.includes(decision)) errors.decision = 'Choose Approve or Reject.';
    if (!note) errors.note = 'Write a response note for the advisor and the student.';
    else if (note.length < MIN_EXIT_EXAM_NOTE_LENGTH) errors.note = `Write at least ${MIN_EXIT_EXAM_NOTE_LENGTH} characters.`;
    else if (note.length > MAX_EXIT_EXAM_NOTE_LENGTH) errors.note = `Write at most ${MAX_EXIT_EXAM_NOTE_LENGTH} characters.`;
    if (Object.keys(errors).length) throw new ExitExamError(400, 'Please correct the highlighted fields.', errors);

    const current = await findRequestForView(id);
    if (!current) throw new ExitExamError(404, 'Exit-exam request not found');
    if (current.status !== ExitExamStatus.PENDING) throw new ExitExamError(409, alreadyDecidedMessage(current));

    // Approve only while the student still has exactly this one remaining failed course.
    if (decision === ExitExamStatus.APPROVED) {
      const query = advisingStudentQuery(String(current.student?._id ?? current.student));
      const student = query ? await findStudentProfile(query) : null;
      const eligibility = student ? await getExitExamEligibility(student) : null;
      const sameCourse = eligibility?.eligible && eligibility.failedCourse.courseId === String(current.course);
      if (!sameCourse) {
        const why = !student
          ? 'the student is no longer an advising student'
          : eligibility.eligible
            ? `the student's remaining failed course is now ${eligibility.failedCourse.code}, not ${current.courseSnapshot.code}`
            : eligibility.message.replace(/\.$/, '').replace(/^./, (c) => c.toLowerCase());
        throw new ExitExamError(409, `Cannot approve: ${why}. You can still reject the request.`);
      }
    }

    const updated = await ExitExamRequest.findOneAndUpdate(
      { _id: id, status: ExitExamStatus.PENDING },
      {
        $set: {
          status: decision,
          'decision.note': note,
          'decision.decidedBy': req.user._id,
          'decision.decidedAt': new Date()
        }
      },
      { returnDocument: 'after', runValidators: true }
    );

    // Someone else decided it between our read and this update.
    if (!updated) {
      const latest = await findRequestForView(id);
      throw new ExitExamError(409, alreadyDecidedMessage(latest));
    }

    // Tell the student (event defined by Member 1). A failed notification never undoes the decision.
    try {
      await notifyStudentEvent({
        studentId: updated.student,
        event: 'exit_exam_decision',
        relatedEntity: { model: 'ExitExamRequest', id: updated._id }
      });
    } catch (notificationError) {
      console.error('Exit-exam decision notification failed:', notificationError.message);
    }

    const saved = await findRequestForView(updated._id);
    return res.status(200).json({
      message: `Request ${ExitExamStatusLabel[decision].toLowerCase()}.`,
      request: formatWithStudent(saved)
    });
  } catch (error) {
    if (error?.name === 'ValidationError') {
      return res.status(400).json({ message: error.message });
    }
    return handleError(error, res, next);
  }
}
