import mongoose from 'mongoose';
import GraduationPlan from '../models/GraduationPlan.js';
import { GraduationPlanError, presentPlan } from '../services/graduationPlanService.js';
import { notifyStudentEvent } from '../services/notificationService.js';

// Req 113 (Coordinator decision) and req 114 (the student's accepted plan), on Ahmed's
// GraduationPlan model (reqs 103-111) as it is: statuses draft / submitted / accepted and the
// decisions[] history. A rejected plan returns to its Advisor as a private draft.

export const MIN_PLAN_NOTE_LENGTH = 3;
export const MAX_PLAN_NOTE_LENGTH = 1000;
const DECISIONS = ['accepted', 'rejected'];

const PLAN_POPULATE = [
  { path: 'student', select: 'fullName email student.studentId student.major' },
  { path: 'advisor', select: 'fullName email' }
];

const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

function sendError(error, res, next) {
  if (error instanceof GraduationPlanError) {
    const { status, message, ...extra } = error;
    return res.status(status).json({ message, ...extra });
  }
  if (error?.name === 'ValidationError' || error?.name === 'CastError') {
    return res.status(400).json({ message: error.message });
  }
  return next(error);
}

// Why a plan can no longer be decided (it is not "submitted" any more).
function notDecidableMessage(plan) {
  const last = plan.decisions?.at(-1);
  const on = last?.decidedAt ? ` on ${dateFormat.format(new Date(last.decidedAt))}` : '';
  if (plan.status === 'accepted') return `This plan was already accepted${on}. A decision is final.`;
  if (plan.status === 'draft' && last?.decision === 'rejected') {
    return `This plan was already returned to the Advisor${on}. It can be decided again after it is resubmitted.`;
  }
  return 'Only a submitted plan can be accepted or rejected.';
}

// Req 113: a Coordinator accepts or rejects a submitted plan with a required response note.
// Accept: status "accepted". Reject: back to "draft" (submittedAt cleared, so the Advisor's
// resubmit (req 107) sets a fresh date). Both are recorded in decisions[]. The update only
// matches a plan that is still submitted, so two Coordinators cannot decide it twice.
export async function decideGraduationPlan(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) throw new GraduationPlanError(400, 'Invalid graduation plan ID.');

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const decision = typeof body.decision === 'string' ? body.decision.trim().toLowerCase() : '';
    const note = typeof body.note === 'string' ? body.note.trim() : '';
    const errors = {};
    if (!DECISIONS.includes(decision)) errors.decision = 'Choose Accept or Reject.';
    if (!note) errors.note = 'Write a response note for the Advisor.';
    else if (note.length < MIN_PLAN_NOTE_LENGTH) errors.note = `Write at least ${MIN_PLAN_NOTE_LENGTH} characters.`;
    else if (note.length > MAX_PLAN_NOTE_LENGTH) errors.note = `Write at most ${MAX_PLAN_NOTE_LENGTH} characters.`;
    if (Object.keys(errors).length) throw new GraduationPlanError(400, 'Please correct the highlighted fields.', { errors });

    const current = await GraduationPlan.findById(id).select('status decisions').lean();
    if (!current) throw new GraduationPlanError(404, 'Graduation plan not found.');
    if (current.status !== 'submitted') throw new GraduationPlanError(409, notDecidableMessage(current));

    const entry = { decision, note, decidedBy: req.user._id, decidedAt: new Date() };
    const update = decision === 'accepted'
      ? { $set: { status: 'accepted' }, $push: { decisions: entry } }
      : { $set: { status: 'draft' }, $unset: { submittedAt: '' }, $push: { decisions: entry } };

    const updated = await GraduationPlan.findOneAndUpdate(
      { _id: id, status: 'submitted' },
      update,
      { returnDocument: 'after', runValidators: true }
    ).populate(PLAN_POPULATE);

    // Decided by someone else between our read and this update.
    if (!updated) {
      const latest = await GraduationPlan.findById(id).select('status decisions').lean();
      throw new GraduationPlanError(409, notDecidableMessage(latest ?? current));
    }

    // Tell the student (event defined by Member 1). A failed notification never undoes the decision.
    try {
      await notifyStudentEvent({
        studentId: updated.student?._id ?? updated.student,
        event: 'graduation_plan_decision',
        relatedEntity: { model: 'GraduationPlan', id: updated._id }
      });
    } catch (notificationError) {
      console.error('Graduation plan decision notification failed:', notificationError.message);
    }

    return res.status(200).json({
      message: decision === 'accepted' ? 'Graduation plan accepted.' : 'Graduation plan returned to the Advisor.',
      plan: await presentPlan(updated)
    });
  } catch (error) {
    return sendError(error, res, next);
  }
}

// Req 114: the logged-in advising student's ACCEPTED graduation plan, or null. Drafts and
// submitted plans are never shown to the student. The student comes from the login token.
export async function getMyAcceptedGraduationPlan(req, res, next) {
  try {
    const plan = await GraduationPlan.findOne({ student: req.user._id, status: 'accepted' })
      .populate(PLAN_POPULATE)
      .sort({ updatedAt: -1 });
    if (!plan) return res.status(200).json({ plan: null });

    const presented = await presentPlan(plan);
    const accepted = [...presented.decisions].reverse().find((item) => item.decision === 'accepted') ?? null;
    // Only what the student needs: the terms, the exit-exam course, the Advisor and the acceptance.
    return res.status(200).json({
      plan: {
        id: presented.id,
        terms: presented.terms,
        exitExamCourse: presented.exitExamCourse,
        advisor: presented.advisor?.fullName ? { fullName: presented.advisor.fullName } : null,
        acceptedAt: accepted?.decidedAt ?? presented.updatedAt,
        note: accepted?.note ?? ''
      }
    });
  } catch (error) {
    return sendError(error, res, next);
  }
}
