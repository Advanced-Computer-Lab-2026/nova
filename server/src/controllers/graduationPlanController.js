import mongoose from 'mongoose';
import GraduationPlan, { GRADUATION_PLAN_STATUSES } from '../models/GraduationPlan.js';
import Role from '../data/enums/role.enum.js';
import User from '../models/User.js';
import { notifyCoordinatorEvent } from '../services/notificationService.js';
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

// Problems that make a plan unusable even as a draft (wrong term, a course that is not remaining,
// a course or term listed twice). Rule problems such as seasons or credit hours may stay in a draft.
const STRUCTURAL_ISSUES = ['invalid_term', 'duplicate_term', 'not_remaining', 'duplicate_course'];

// Req 106: the Advisor saves an unfinished graduation plan as a private draft. Not every course
// needs a term yet and rule issues may remain; they must all be fixed before submitting (req 107).
// A draft is visible only to the Advisor who created it.
export async function saveDraftGraduationPlan(req, res, next) {
  try {
    checkBody(req.body, ['studentId', 'terms']);
    const context = await loadPlanningContext(req.body.studentId);
    const terms = orderTerms(context, normalizePlanTerms(req.body.terms));

    const existing = await findOpenPlan(req.user._id, context.student._id);
    if (existing) {
      throw new GraduationPlanError(409, 'You already have an open graduation plan for this student. Open it from your plans instead of creating another.', { planId: String(existing._id) });
    }

    const result = checkPlan(context, terms);
    const structural = result.issues.filter((issue) => STRUCTURAL_ISSUES.includes(issue.code));
    if (structural.length > 0) {
      throw new GraduationPlanError(400, 'The draft could not be saved.', { issues: structural });
    }

    const plan = await GraduationPlan.create({
      student: context.student._id,
      advisor: req.user._id,
      status: 'draft',
      terms,
      creditHourLimit: context.creditHourLimit.hours
    });
    await plan.populate(PLAN_POPULATE);
    return res.status(201).json({ status: 'success', plan: await presentPlan(plan), check: checkPlan(context, terms, { requireComplete: true }) });
  } catch (error) {
    return sendError(error, res, next);
  }
}

// The signed-in Advisor's own plans, newest first. ?status=draft limits the list.
// Drafts are private, so an Advisor only ever sees drafts they created.
export async function listMyGraduationPlans(req, res, next) {
  try {
    const query = { advisor: req.user._id };
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    if (status) {
      if (!GRADUATION_PLAN_STATUSES.includes(status)) {
        throw new GraduationPlanError(400, `status must be one of: ${GRADUATION_PLAN_STATUSES.join(', ')}.`);
      }
      query.status = status;
    }
    const plans = await GraduationPlan.find(query).populate(PLAN_POPULATE).sort({ updatedAt: -1 });
    return res.status(200).json({ plans: await Promise.all(plans.map(presentPlan)) });
  } catch (error) {
    return sendError(error, res, next);
  }
}

// Req 104: the Advisor updates a graduation plan they created while it is still a draft.
// A submitted (or accepted) plan cannot be updated.
export async function updateGraduationPlan(req, res, next) {
  try {
    checkBody(req.body, ['terms']);
    const plan = await findOwnPlan(req);
    if (plan.status !== 'draft') {
      throw new GraduationPlanError(409, 'A submitted graduation plan cannot be updated.');
    }

    const context = await loadPlanningContext(String(plan.student));
    const terms = orderTerms(context, normalizePlanTerms(req.body.terms));
    const result = checkPlan(context, terms);
    const structural = result.issues.filter((issue) => STRUCTURAL_ISSUES.includes(issue.code));
    if (structural.length > 0) {
      throw new GraduationPlanError(400, 'The changes could not be saved.', { issues: structural });
    }

    plan.terms = terms;
    plan.exitExamCourse = result.usesExitExam ? context.exitExamCourse.courseId : undefined;
    plan.creditHourLimit = context.creditHourLimit.hours ?? undefined;
    await plan.save();
    await plan.populate(PLAN_POPULATE);
    return res.status(200).json({ status: 'success', plan: await presentPlan(plan), check: checkPlan(context, terms, { requireComplete: true }) });
  } catch (error) {
    return sendError(error, res, next);
  }
}

// Req 105: the Advisor deletes a graduation plan they created while it is still a draft.
// A submitted (or accepted) plan cannot be deleted.
export async function deleteGraduationPlan(req, res, next) {
  try {
    const plan = await findOwnPlan(req);
    if (plan.status !== 'draft') {
      throw new GraduationPlanError(409, 'A submitted graduation plan cannot be deleted.');
    }
    await plan.deleteOne();
    return res.status(200).json({ status: 'success', message: 'The draft graduation plan was deleted.' });
  } catch (error) {
    return sendError(error, res, next);
  }
}

// Req 107: the Advisor submits a finalized graduation plan. Allowed only when every remaining
// course is assigned to one of the next Winter, Spring or Summer terms (or the only unassigned
// course is the failed course with an approved exit exam, reqs 108/109) and every rule passes.
// The submitted plan becomes read-only while awaiting the Coordinator's decision.
export async function submitGraduationPlan(req, res, next) {
  try {
    const plan = await findOwnPlan(req);
    if (plan.status !== 'draft') {
      throw new GraduationPlanError(409, 'This graduation plan has already been submitted.');
    }

    // Re-checked against the student's current record, which may have changed since saving.
    const context = await loadPlanningContext(String(plan.student));
    const terms = plan.terms.map((term) => ({ academicYear: term.academicYear, season: term.season, courses: term.courses.map(String) }));
    const result = checkPlan(context, terms, { requireComplete: true });
    if (result.issues.length > 0) {
      throw new GraduationPlanError(400, 'The plan cannot be submitted until every remaining course is assigned and all rules pass.', { issues: result.issues });
    }

    plan.status = 'submitted';
    plan.submittedAt = new Date();
    plan.exitExamCourse = result.usesExitExam ? context.exitExamCourse.courseId : undefined;
    plan.creditHourLimit = context.creditHourLimit.hours ?? undefined;
    await plan.save();
    try {
      await notifyCoordinatorEvent({
        studentId: plan.student,
        event: 'graduation_plan_submitted',
        relatedEntity: { model: 'GraduationPlan', id: plan._id }
      });
    } catch (notificationError) {
      console.error('Graduation-plan submission notification failed:', notificationError.message);
    }
    await plan.populate(PLAN_POPULATE);
    return res.status(200).json({ status: 'success', plan: await presentPlan(plan) });
  } catch (error) {
    return sendError(error, res, next);
  }
}

// Statuses that count as submitted (drafts are never included; a rejected plan returns to draft).
const SUBMITTED_STATUSES = ['submitted', 'accepted'];

// Req 110: submitted graduation plans and their statuses, newest submission first.
// An Advisor sees the plans they submitted; a Coordinator sees every submitted plan.
// Private drafts are never listed here.
// Req 111: a Coordinator filters by ?status=submitted|accepted, ?advisorId=<user id> and the
// submission date range ?submittedFrom=YYYY-MM-DD&submittedTo=YYYY-MM-DD (both days included).
// Filters may be combined. Drafts are excluded because they are private to their Advisor.
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const queryText = (req, name) => (typeof req.query[name] === 'string' ? req.query[name].trim() : '');

function parseDay(value, name) {
  if (!DATE_PATTERN.test(value) || Number.isNaN(new Date(`${value}T00:00:00.000Z`).getTime())) {
    throw new GraduationPlanError(400, `${name} must be a date in YYYY-MM-DD format.`);
  }
  return new Date(`${value}T00:00:00.000Z`);
}

export async function listSubmittedGraduationPlans(req, res, next) {
  try {
    const query = { status: { $in: SUBMITTED_STATUSES } };
    if (req.user.role === Role.ADVISOR) query.advisor = req.user._id;

    const status = queryText(req, 'status');
    if (status) {
      if (!SUBMITTED_STATUSES.includes(status)) {
        throw new GraduationPlanError(400, `status must be one of: ${SUBMITTED_STATUSES.join(', ')}.`);
      }
      query.status = status;
    }

    const advisorId = queryText(req, 'advisorId');
    if (advisorId && req.user.role === Role.COORDINATOR) {
      if (!mongoose.isValidObjectId(advisorId)) throw new GraduationPlanError(400, 'Invalid Advisor filter.');
      query.advisor = advisorId;
    }

    const from = queryText(req, 'submittedFrom');
    const to = queryText(req, 'submittedTo');
    if (from || to) {
      query.submittedAt = {};
      if (from) query.submittedAt.$gte = parseDay(from, 'submittedFrom');
      if (to) {
        const end = parseDay(to, 'submittedTo');
        end.setUTCDate(end.getUTCDate() + 1);
        query.submittedAt.$lt = end;
      }
      if (from && to && query.submittedAt.$gte >= query.submittedAt.$lt) {
        throw new GraduationPlanError(400, 'The "from" date must be on or before the "to" date.');
      }
    }

    // Req 112: ?search= matches the student ID, or the Advisor's name or GUC email (case-insensitive).
    // It combines with the req 111 filters above.
    const search = queryText(req, 'search').slice(0, 100);
    if (search) {
      const pattern = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      const [studentIds, advisorIds] = await Promise.all([
        User.find({ 'student.studentId': pattern }).distinct('_id'),
        User.find({ role: Role.ADVISOR, $or: [{ fullName: pattern }, { email: pattern }] }).distinct('_id')
      ]);
      query.$or = [{ student: { $in: studentIds } }, { advisor: { $in: advisorIds } }];
    }

    const plans = await GraduationPlan.find(query).populate(PLAN_POPULATE).sort({ submittedAt: -1 });
    return res.status(200).json({ count: plans.length, plans: await Promise.all(plans.map(presentPlan)) });
  } catch (error) {
    return sendError(error, res, next);
  }
}

// Req 111: choices for the Coordinator's filter dropdowns: the statuses and every Advisor who
// has submitted a plan.
export async function getSubmittedPlanFilterOptions(req, res, next) {
  try {
    const advisorIds = await GraduationPlan.distinct('advisor', { status: { $in: SUBMITTED_STATUSES } });
    const advisors = await User.find({ _id: { $in: advisorIds } }).select('fullName email').sort({ fullName: 1 }).lean();
    return res.status(200).json({
      statuses: SUBMITTED_STATUSES,
      advisors: advisors.map((advisor) => ({ id: String(advisor._id), fullName: advisor.fullName, email: advisor.email }))
    });
  } catch (error) {
    return sendError(error, res, next);
  }
}

// One plan. The creating Advisor can open it in any status; a Coordinator can open it only once
// it has been submitted, because drafts are private to their creator.
export async function getGraduationPlan(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw new GraduationPlanError(400, 'Invalid graduation plan ID.');
    const plan = await GraduationPlan.findById(req.params.id);
    const canView = plan && (req.user.role === Role.COORDINATOR
      ? SUBMITTED_STATUSES.includes(plan.status)
      : plan.advisor.equals(req.user._id));
    if (!canView) throw new GraduationPlanError(404, 'Graduation plan not found.');
    await plan.populate(PLAN_POPULATE);
    return res.status(200).json({ plan: await presentPlan(plan) });
  } catch (error) {
    return sendError(error, res, next);
  }
}
