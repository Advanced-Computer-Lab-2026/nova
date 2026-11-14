import mongoose from 'mongoose';
import AcademicTerm from '../models/AcademicTerm.js';
import StudentSchedule from '../models/StudentSchedule.js';
import User from '../models/User.js';
import WholeScheduleSwapRequest, { SwapStatus, SwapStatusLabel } from '../models/WholeScheduleSwapRequest.js';
import { notifyStudentEvent } from '../services/notificationService.js';
import { handleError, httpError } from '../services/scheduleTemplateService.js';
import {
  exchangeScheduleCourses,
  expireOverdueRequests,
  findEligibleTemplates,
  findProcessedSchedule,
  loadGroupDescriptions,
  loadScheduleCodes,
  reservationsAreConsistent,
  sameSet,
  scheduleCodes,
  snapshotSchedule,
  swapDeadlinePassed
} from '../services/wholeScheduleSwapService.js';

const relatedEntity = (request) => ({ model: 'WholeScheduleSwapRequest', id: request._id });

// A swap request is never shown together with the requester's name, ID or e-mail (req 36).
const NO_PROCESSED_SCHEDULE = 'You do not have a processed schedule yet.';

// Tells students whose current group is one of the desired groups that a request exists.
// Best effort: a notification problem must never undo the request.
async function notifyPossibleCompleters(request, requesterCodes) {
  try {
    const candidates = await StudentSchedule.find({
      term: request.term,
      status: 'processed',
      student: { $ne: request.requester },
      sourceTemplate: { $in: request.desiredGroups.map((group) => group.template) }
    }).populate('courses.course', 'code');
    await Promise.all(
      candidates
        .filter((schedule) => sameSet(scheduleCodes(schedule), requesterCodes))
        .map((schedule) => notifyStudentEvent({ studentId: schedule.student, event: 'group_swap_open', relatedEntity: relatedEntity(request) }))
    );
  } catch (error) {
    console.error('Swap request notification failed:', error.message);
  }
}

// Req 35: submit a whole-schedule swap request by choosing one or more desired groups.
// The current group and schedule are taken from the student's processed schedule, never from the request body.
export async function createSwapRequest(req, res, next) {
  try {
    const studentId = req.user._id;
    const desired = req.body?.desiredTemplateIds;
    if (!Array.isArray(desired) || desired.length === 0) throw httpError(400, 'Select at least one desired group.');
    if (!desired.every((id) => mongoose.isValidObjectId(id))) throw httpError(400, 'One of the selected groups is not valid.');
    const desiredIds = [...new Set(desired.map(String))];

    const schedule = await findProcessedSchedule(studentId);
    if (!schedule) throw httpError(404, NO_PROCESSED_SCHEDULE);
    if (!schedule.sourceTemplate) throw httpError(409, 'Your schedule is not linked to a standard group, so it cannot be swapped.');
    if (swapDeadlinePassed(schedule.term)) throw httpError(409, 'The whole-schedule swap deadline has passed.');

    await expireOverdueRequests({ requester: studentId });
    const existing = await WholeScheduleSwapRequest.exists({ requester: studentId, term: schedule.term._id, status: SwapStatus.OPEN });
    if (existing) throw httpError(409, 'You already have an open swap request. Withdraw it before submitting a new one.');

    const eligible = await findEligibleTemplates(schedule);
    const eligibleById = new Map(eligible.map(({ template }) => [String(template._id), template]));
    if (desiredIds.some((id) => !eligibleById.has(id))) {
      throw httpError(400, 'Only groups with exactly the same courses as your schedule can be selected.');
    }

    await schedule.populate({ path: 'courses.offering', select: 'slots' });
    const requesterCodes = scheduleCodes(schedule);

    let request;
    try {
      request = await WholeScheduleSwapRequest.create({
        requester: studentId,
        term: schedule.term._id,
        requesterSchedule: schedule._id,
        requesterTemplate: schedule.sourceTemplate,
        requesterGroupNumber: schedule.groupNumber ?? '',
        courseCodes: requesterCodes,
        desiredGroups: desiredIds.map((id) => ({ template: id, groupNumber: eligibleById.get(id).groupNumber })),
        requesterCourses: snapshotSchedule(schedule)
      });
    } catch (error) {
      if (error.code === 11000) throw httpError(409, 'You already have an open swap request. Withdraw it before submitting a new one.');
      throw error;
    }

    await notifyPossibleCompleters(request, requesterCodes);

    const groups = eligible
      .filter(({ template }) => desiredIds.includes(String(template._id)))
      .map(({ template, courses }) => ({
        templateId: String(template._id), groupNumber: template.groupNumber, major: template.major, semester: template.semester, courses
      }));
    return res.status(201).json({
      message: 'Your swap request is open.',
      request: {
        id: String(request._id),
        status: request.status,
        statusLabel: SwapStatusLabel[request.status],
        submittedAt: request.createdAt,
        fromGroup: { groupNumber: request.requesterGroupNumber, courses: request.requesterCourses },
        desiredGroups: groups
      }
    });
  } catch (error) {
    return handleError(error, res, next);
  }
}

// Req 36: open requests from other students that the logged-in student can complete,
// meaning their current group is one of the requester's desired groups. Requester identity is never returned.
export async function listOpenSwapRequests(req, res, next) {
  try {
    const me = req.user._id;
    const schedule = await findProcessedSchedule(me);
    if (!schedule) throw httpError(404, NO_PROCESSED_SCHEDULE);

    const deadline = schedule.term.wholeScheduleSwapDeadline ?? null;
    const base = { swapDeadline: deadline, swapOpen: !swapDeadlinePassed(schedule.term), yourGroupNumber: schedule.groupNumber ?? null };
    if (!schedule.sourceTemplate || !base.swapOpen) return res.status(200).json({ ...base, requests: [] });

    await expireOverdueRequests({ term: schedule.term._id });
    const requests = await WholeScheduleSwapRequest.find({
      term: schedule.term._id,
      status: SwapStatus.OPEN,
      requester: { $ne: me },
      'desiredGroups.template': schedule.sourceTemplate,
      courseCodes: scheduleCodes(schedule)
    }).sort({ createdAt: 1 });

    // Only requests whose requester is still in the group they asked to leave can be completed.
    const requesterSchedules = await StudentSchedule.find({
      _id: { $in: requests.map((request) => request.requesterSchedule) },
      status: 'processed'
    }).select('sourceTemplate');
    const currentTemplate = new Map(requesterSchedules.map((item) => [String(item._id), String(item.sourceTemplate)]));
    const valid = requests.filter((request) => currentTemplate.get(String(request.requesterSchedule)) === String(request.requesterTemplate));

    const groups = await loadGroupDescriptions([...new Set(valid.flatMap((request) => request.desiredGroups.map((group) => String(group.template))))]);
    return res.status(200).json({
      ...base,
      requests: valid.map((request) => ({
        id: String(request._id),
        submittedAt: request.createdAt,
        requesterGroup: { groupNumber: request.requesterGroupNumber, courses: request.requesterCourses },
        desiredGroups: request.desiredGroups.map((group) => groups.get(String(group.template))).filter(Boolean),
        yourCurrentGroupIsDesired: true
      }))
    });
  } catch (error) {
    return handleError(error, res, next);
  }
}

// Req 37: complete another student's request. The first valid completion wins; both students'
// groups and slots are exchanged in one transaction, so nobody ends up half swapped.
export async function completeSwapRequest(req, res, next) {
  const session = await mongoose.startSession();
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) throw httpError(400, 'Invalid swap request.');
    const completerId = req.user._id;

    await expireOverdueRequests({ _id: id });

    let outcome;
    await session.withTransaction(async () => {
      const request = await WholeScheduleSwapRequest.findById(id).session(session);
      if (!request) throw httpError(404, 'Swap request not found.');
      if (String(request.requester) === String(completerId)) throw httpError(403, 'You cannot complete your own swap request.');
      if (request.status !== SwapStatus.OPEN) throw httpError(409, `This swap request is no longer open (${SwapStatusLabel[request.status].toLowerCase()}).`);

      const term = await AcademicTerm.findById(request.term).select('wholeScheduleSwapDeadline').session(session);
      if (swapDeadlinePassed(term)) throw httpError(409, 'The whole-schedule swap deadline has passed.');

      const completerSchedule = await StudentSchedule.findOne({ student: completerId, term: request.term, status: 'processed' }).session(session);
      if (!completerSchedule?.sourceTemplate) throw httpError(409, NO_PROCESSED_SCHEDULE);
      if (!request.desiredGroups.some((group) => String(group.template) === String(completerSchedule.sourceTemplate))) {
        throw httpError(403, 'Your current group is not one of the groups this student asked for.');
      }
      if (!sameSet(await loadScheduleCodes(completerSchedule, session), request.courseCodes)) {
        throw httpError(409, 'Your courses are not exactly the same as this request, so it cannot be completed.');
      }

      const requesterSchedule = await StudentSchedule.findOne({ _id: request.requesterSchedule, student: request.requester, status: 'processed' }).session(session);
      if (!requesterSchedule || String(requesterSchedule.sourceTemplate) !== String(request.requesterTemplate)) {
        throw httpError(409, 'The requester’s schedule has changed, so this request can no longer be completed.');
      }
      if (!sameSet(await loadScheduleCodes(requesterSchedule, session), request.courseCodes)) {
        throw httpError(409, 'The requester’s courses have changed, so this request can no longer be completed.');
      }
      if (!reservationsAreConsistent(requesterSchedule.courses) || !reservationsAreConsistent(completerSchedule.courses)) {
        throw httpError(409, 'A schedule’s capacity records need reconciliation before a swap. No changes were saved.');
      }
      const exchanged = exchangeScheduleCourses(requesterSchedule.courses, completerSchedule.courses);
      if (!exchanged) throw httpError(409, 'The two schedules do not hold the same course offerings, so they cannot be swapped.');

      // The completer's schedule as it is before the exchange, for the request's history.
      await completerSchedule.populate([{ path: 'courses.course', select: 'code name' }, { path: 'courses.offering', select: 'slots' }]);
      const completerCourses = snapshotSchedule(completerSchedule);

      // Claim the request first: of two students completing it at once, only one can pass this.
      const claimed = await WholeScheduleSwapRequest.findOneAndUpdate(
        { _id: request._id, status: SwapStatus.OPEN },
        { $set: {
          status: SwapStatus.COMPLETED,
          completedBy: completerId,
          completerSchedule: completerSchedule._id,
          completerTemplate: completerSchedule.sourceTemplate,
          completerGroupNumber: completerSchedule.groupNumber ?? '',
          completerCourses,
          completedAt: new Date()
        } },
        { returnDocument: 'after', session }
      );
      if (!claimed) throw httpError(409, 'This swap request was just completed by another student.');

      // Every seat stays reserved by exactly one schedule, so no slot capacity counter changes.
      const requesterTemplate = requesterSchedule.sourceTemplate;
      const requesterGroup = requesterSchedule.groupNumber;
      const applyTo = async (schedule, nextCourses, nextTemplate, nextGroup) => {
        const updated = await StudentSchedule.updateOne(
          { _id: schedule._id, status: 'processed', sourceTemplate: schedule.sourceTemplate },
          { $set: { courses: nextCourses, sourceTemplate: nextTemplate, groupNumber: nextGroup } },
          { session }
        );
        if (updated.modifiedCount !== 1) throw httpError(409, 'A schedule changed during the swap. No changes were saved.');
      };
      await applyTo(requesterSchedule, exchanged.requester, completerSchedule.sourceTemplate, completerSchedule.groupNumber);
      await applyTo(completerSchedule, exchanged.completer, requesterTemplate, requesterGroup);
      await User.updateOne({ _id: request.requester }, { 'student.standardScheduleTemplate': completerSchedule.sourceTemplate }, { session });
      await User.updateOne({ _id: completerId }, { 'student.standardScheduleTemplate': requesterTemplate }, { session });

      // The completer's own open request was about the group they have just left.
      await WholeScheduleSwapRequest.updateMany(
        { requester: completerId, term: request.term, status: SwapStatus.OPEN, _id: { $ne: request._id } },
        { $set: { status: SwapStatus.WITHDRAWN, withdrawnAt: new Date(), withdrawnReason: 'Withdrawn automatically because you completed another student’s swap request.' } },
        { session }
      );

      outcome = { request: claimed, fromGroup: completerSchedule.groupNumber ?? '', toGroup: requesterGroup ?? '' };
    });

    // Notifications are sent after the swap is saved and can never undo it.
    for (const studentId of [outcome.request.requester, completerId]) {
      try {
        await notifyStudentEvent({ studentId, event: 'group_swap_completed', relatedEntity: relatedEntity(outcome.request) });
      } catch (notificationError) {
        console.error('Swap completion notification failed:', notificationError.message);
      }
    }

    return res.status(200).json({
      message: `Swap completed. You moved from group ${outcome.fromGroup} to group ${outcome.toGroup}.`,
      fromGroup: outcome.fromGroup,
      toGroup: outcome.toGroup
    });
  } catch (error) {
    return handleError(error, res, next);
  } finally {
    await session.endSession();
  }
}

// Req 38: the requests the student submitted, and the ones they completed for someone else.
// For a request the student completed, the requester stays anonymous.
export async function listMySwapRequests(req, res, next) {
  try {
    const me = req.user._id;
    await expireOverdueRequests({ requester: me });
    const requests = await WholeScheduleSwapRequest.find({ $or: [{ requester: me }, { completedBy: me }] })
      .sort({ createdAt: -1 })
      .limit(100);

    const groups = await loadGroupDescriptions([...new Set(requests.flatMap((request) => request.desiredGroups.map((group) => String(group.template))))]);
    const mySchedules = await StudentSchedule.find({ student: me, status: 'processed' }).select('term sourceTemplate');
    const currentTemplate = new Map(mySchedules.map((item) => [String(item.term), String(item.sourceTemplate)]));

    return res.status(200).json({
      requests: requests.map((request) => {
        const submitted = String(request.requester) === String(me);
        const base = {
          id: String(request._id),
          role: submitted ? 'submitted' : 'completed',
          status: request.status,
          statusLabel: SwapStatusLabel[request.status],
          submittedAt: request.createdAt,
          completedAt: request.completedAt ?? null,
          withdrawnAt: request.withdrawnAt ?? null,
          withdrawnReason: request.withdrawnReason ?? null,
          expiredAt: request.expiredAt ?? null
        };
        if (!submitted) {
          return {
            ...base,
            fromGroup: { groupNumber: request.completerGroupNumber, courses: request.completerCourses ?? [] },
            toGroup: { groupNumber: request.requesterGroupNumber, courses: request.requesterCourses },
            desiredGroups: []
          };
        }
        return {
          ...base,
          fromGroup: { groupNumber: request.requesterGroupNumber, courses: request.requesterCourses },
          toGroup: request.status === SwapStatus.COMPLETED
            ? { groupNumber: request.completerGroupNumber, courses: request.completerCourses ?? [] }
            : null,
          desiredGroups: request.desiredGroups.map((group) => groups.get(String(group.template))).filter(Boolean),
          // An open request whose owner was moved to another group by a Coordinator can no longer be completed.
          groupChanged: request.status === SwapStatus.OPEN
            && currentTemplate.has(String(request.term))
            && currentTemplate.get(String(request.term)) !== String(request.requesterTemplate)
        };
      })
    });
  } catch (error) {
    return handleError(error, res, next);
  }
}

// Req 39: withdraw your own open request. Completed, withdrawn and expired requests cannot be withdrawn.
export async function withdrawSwapRequest(req, res, next) {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) throw httpError(400, 'Invalid swap request.');
    const me = req.user._id;

    const existing = await WholeScheduleSwapRequest.findOne({ _id: id, requester: me });
    if (!existing) throw httpError(404, 'Swap request not found.');
    await expireOverdueRequests({ _id: id });

    // One conditional write: if the request was completed or expired a moment ago, nothing changes.
    const withdrawn = await WholeScheduleSwapRequest.findOneAndUpdate(
      { _id: id, requester: me, status: SwapStatus.OPEN },
      { $set: { status: SwapStatus.WITHDRAWN, withdrawnAt: new Date() } },
      { returnDocument: 'after' }
    );
    if (!withdrawn) {
      const current = await WholeScheduleSwapRequest.findById(id).select('status');
      throw httpError(409, `A ${SwapStatusLabel[current?.status ?? existing.status].toLowerCase()} swap request cannot be withdrawn.`);
    }
    return res.status(200).json({
      message: 'Your swap request was withdrawn.',
      request: { id: String(withdrawn._id), status: withdrawn.status, statusLabel: SwapStatusLabel[withdrawn.status], withdrawnAt: withdrawn.withdrawnAt }
    });
  } catch (error) {
    return handleError(error, res, next);
  }
}
