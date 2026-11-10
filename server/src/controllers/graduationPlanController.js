import mongoose from 'mongoose';
import GraduationPlan from '../models/GraduationPlan.js';
import {
  GraduationPlanError,
  checkPlan,
  loadPlanningContext,
  normalizePlanTerms,
  orderTerms,
  presentPlan
} from '../services/graduationPlanService.js';

const PLAN_POPULATE = [
  { path: 'student', select: 'fullName email student.studentId student.major' },
  { path: 'advisor', select: 'fullName email' }
];

function sendError(error, res, next) {
  if (error instanceof GraduationPlanError) {
    const { status, message, ...extra } = error;
    return res.status(status).json({ message, ...extra });
  }
  if (error.name === 'ValidationError' || error.name === 'CastError') {
    return res.status(400).json({ message: 'Validation failed', errors: [error.message] });
  }
  return next(error);
}

function checkBody(body, allowed) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new GraduationPlanError(400, 'Request body must be a valid object.');
  }
  const unexpected = Object.keys(body).filter((field) => !allowed.includes(field));
  if (unexpected.length > 0) throw new GraduationPlanError(400, 'Unexpected fields in request body.', { fields: unexpected });
}

// The plan if it exists and the signed-in Advisor created it; drafts are private to their creator.
async function findOwnPlan(req) {
  if (!mongoose.isValidObjectId(req.params.id)) throw new GraduationPlanError(400, 'Invalid graduation plan ID.');
  const plan = await GraduationPlan.findById(req.params.id);
  if (!plan || !plan.advisor.equals(req.user._id)) throw new GraduationPlanError(404, 'Graduation plan not found.');
  return plan;
}

// The Advisor's own plan for the student that is still a draft or awaiting a decision.
const findOpenPlan = (advisorId, studentId) =>
  GraduationPlan.findOne({ advisor: advisorId, student: studentId, status: { $in: ['draft', 'submitted'] } }).select('_id status');

// Req 103: everything the planner needs for one advising student: remaining courses with credit
// hours, offering seasons and prerequisites, the credit-hour limit and the next terms. Also returns the Advisor's own open plan for the student, if any.
export async function getPlanningData(req, res, next) {
  try {
    const context = await loadPlanningContext(req.params.studentIdentifier);
    const openPlan = await findOpenPlan(req.user._id, context.student._id);
    return res.status(200).json({
      student: context.studentSummary,
      creditHourLimit: context.creditHourLimit,
      remaining: context.remaining,
      upcomingTerms: context.upcomingTerms,
      exitExamCourse: context.exitExamCourse,
      openPlan: openPlan ? { id: String(openPlan._id), status: openPlan.status } : null
    });
  } catch (error) {
    return sendError(error, res, next);
  }
}

// Live check used by the planner while the Advisor places courses. Saves nothing.
export async function checkGraduationPlan(req, res, next) {
  try {
    checkBody(req.body, ['studentId', 'terms']);
    const context = await loadPlanningContext(req.body.studentId);
    const terms = normalizePlanTerms(req.body.terms);
    return res.status(200).json(checkPlan(context, terms, { requireComplete: true }));
  } catch (error) {
    return sendError(error, res, next);
  }
}

// Req 103: the Advisor creates a graduation plan that assigns every remaining course to the next
// Winter, Spring or Summer terms, respecting offering seasons, prerequisite order and the
// per-term credit-hour limit. The plan stays a private draft until it is submitted.
export async function createGraduationPlan(req, res, next) {
  try {
    checkBody(req.body, ['studentId', 'terms']);
    const context = await loadPlanningContext(req.body.studentId);
    const terms = orderTerms(context, normalizePlanTerms(req.body.terms));

    const existing = await findOpenPlan(req.user._id, context.student._id);
    if (existing) {
      throw new GraduationPlanError(409, 'You already have an open graduation plan for this student. Open it from your plans instead of creating another.', { planId: String(existing._id) });
    }

    const result = checkPlan(context, terms, { requireComplete: true });
    if (result.issues.length > 0) {
      throw new GraduationPlanError(400, 'The graduation plan breaks one or more rules.', { issues: result.issues });
    }

    const plan = await GraduationPlan.create({
      student: context.student._id,
      advisor: req.user._id,
      status: 'draft',
      terms,
      exitExamCourse: result.usesExitExam ? context.exitExamCourse.courseId : undefined,
      creditHourLimit: context.creditHourLimit.hours ?? undefined
    });
    await plan.populate(PLAN_POPULATE);
    return res.status(201).json({ status: 'success', plan: await presentPlan(plan) });
  } catch (error) {
    return sendError(error, res, next);
  }
}

// One plan. In this requirement only its creating Advisor can open it.
export async function getGraduationPlan(req, res, next) {
  try {
    const plan = await findOwnPlan(req);
    await plan.populate(PLAN_POPULATE);
    return res.status(200).json({ plan: await presentPlan(plan) });
  } catch (error) {
    return sendError(error, res, next);
  }
}
