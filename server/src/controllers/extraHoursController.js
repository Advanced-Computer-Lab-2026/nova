import ExtraHoursRequest, { DECISIONS, SETTLEMENT_OPTIONS, SETTLEMENT_STATUSES } from '../models/ExtraHoursRequest.js';
import { buildExtraHoursQuote, findVisibleRequest, objectId, scopeFor, viewPopulation } from '../services/extraHoursService.js';
import { ExtraHoursError, transitionExtraHours } from '../services/extraHoursRules.js';
import { notifyCoordinatorEvent, notifyStudentEvent } from '../services/notificationService.js';
import User from '../models/User.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Course from '../models/Course.js';

const handle = fn => async (req, res, next) => {
  try { await fn(req, res); }
  catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'An active extra-hours request already exists for this student and term.' });
    next(error);
  }
};
const notify = async (fn, payload) => {
  try { await fn(payload); } catch (error) { console.error('Extra-hours notification failed:', error.message); }
};

export const extraHoursOptions = handle(async (req, res) => {
  const [students, terms, courses] = await Promise.all([
    User.find({ role: 'advising_student', isActive: true, 'student.assignedAdvisor': req.user._id }).select('fullName student.studentId').sort({ fullName: 1 }).lean(),
    AcademicTerm.find({ endDate: { $gte: new Date() } }).select('academicYear season').sort({ startDate: 1 }).lean(),
    Course.find({ creditHours: { $gt: 0 } }).select('code name creditHours offeringSeasons').sort({ code: 1 }).lean()
  ]);
  res.json({ students, terms, courses });
});

export const previewExtraHours = handle(async (req, res) => {
  res.json({ quote: await buildExtraHoursQuote(req.body ?? {}, req.user._id) });
});

export const createExtraHours = handle(async (req, res) => {
  const quote = await buildExtraHoursQuote(req.body ?? {}, req.user._id);
  const created = await ExtraHoursRequest.create({
    ...quote, requestedBy: req.user._id,
    history: [{ action: 'submitted', actor: req.user._id, decision: 'pending', settlementStatus: 'not_available' }]
  });
  await notify(notifyCoordinatorEvent, { studentId: created.student, event: 'extra_hours_pending', relatedEntity: { model: 'ExtraHoursRequest', id: created._id } });
  res.status(201).json({ request: await findVisibleRequest(String(created._id), req.user) });
});

export const listExtraHours = handle(async (req, res) => {
  const filter = { ...scopeFor(req.user) };
  const enums = { decision: DECISIONS, settlementOption: SETTLEMENT_OPTIONS, settlementStatus: SETTLEMENT_STATUSES };
  for (const [key, values] of Object.entries(enums)) {
    if (req.query[key] && req.query[key] !== 'all') {
      if (!values.includes(req.query[key])) throw new ExtraHoursError(400, `Invalid ${key} filter.`);
      filter[key] = req.query[key];
    }
  }
  if (req.query.studentId) {
    if (typeof req.query.studentId !== 'string' || !/^\d{2}-\d{4,5}$/.test(req.query.studentId.trim())) throw new ExtraHoursError(400, 'Search using a full student ID (for example 61-1001).');
    filter.studentNumber = req.query.studentId.trim();
  }
  if (req.query.advisorId) {
    objectId(req.query.advisorId, 'advisor ID');
    // An Advisor filter cannot widen the caller's own request scope.
    if (req.user.role === 'advisor' && req.query.advisorId !== String(req.user._id)) throw new ExtraHoursError(403, 'You may view only your own requests.');
    filter.requestedBy = req.query.advisorId;
  }
  const page = Number(req.query.page ?? 1);
  if (!Number.isInteger(page) || page < 1 || page > 100000) throw new ExtraHoursError(400, 'Invalid page.');
  const limit = 25;
  const [requests, total, advisors] = await Promise.all([
    ExtraHoursRequest.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).populate(viewPopulation).lean(),
    ExtraHoursRequest.countDocuments(filter),
    ExtraHoursRequest.find(scopeFor(req.user)).distinct('requestedBy')
  ]);
  // The requesting-advisor menu includes previous advisors, even if no longer active.
  const advisorOptions = await User.find({ _id: { $in: advisors } }).select('fullName email').sort({ fullName: 1 }).lean();
  res.json({ requests, total, page, limit, advisors: advisorOptions });
});

export const getExtraHours = handle(async (req, res) => {
  res.json({ request: await findVisibleRequest(req.params.id, req.user) });
});

export const decideExtraHours = handle(async (req, res) => {
  const current = await findVisibleRequest(req.params.id, req.user);
  const { decision, note } = req.body ?? {};
  if (!['approved', 'rejected'].includes(decision)) throw new ExtraHoursError(400, 'Choose approved or rejected.');
  const { event, ...state } = transitionExtraHours(current, decision, req.user._id, note);
  let quote;
  if (decision === 'approved') {
    quote = await buildExtraHoursQuote({ studentId: current.studentNumber, termId: String(current.term._id), courseIds: current.items.map(item => String(item.course)), requestedHours: current.requestedHours }, current.requestedBy._id, { enforceAssignment: false });
    // A Coordinator confirms the submitted, itemized cost; changes require a new request.
    if (quote.totalCost !== current.totalCost || quote.items.some(item => {
      const prior = current.items.find(previous => String(previous.course) === String(item.course));
      return !prior || prior.creditHours !== item.creditHours || prior.pricePerHour !== item.pricePerHour;
    })) throw new ExtraHoursError(409, 'Course hours or prices changed. Ask the Advisor to withdraw and submit a new request.');
  }
  const updated = await ExtraHoursRequest.findOneAndUpdate(
    { _id: current._id, decision: 'pending' },
    { $set: { ...state, ...(quote ? { eligibility: quote.eligibility, items: quote.items, totalCost: quote.totalCost } : {}) }, $push: { history: event } },
    { returnDocument: 'after', runValidators: true }
  );
  if (!updated) throw new ExtraHoursError(409, 'This request was already decided or withdrawn. Refresh the list.');
  await notify(notifyStudentEvent, { studentId: updated.student, event: 'extra_hours_decision', relatedEntity: { model: 'ExtraHoursRequest', id: updated._id } });
  res.json({ request: await findVisibleRequest(req.params.id, req.user) });
});

export const withdrawExtraHours = handle(async (req, res) => {
  const current = await findVisibleRequest(req.params.id, req.user);
  const { event, ...state } = transitionExtraHours(current, 'withdrawn', req.user._id);
  const updated = await ExtraHoursRequest.findOneAndUpdate(
    { _id: current._id, requestedBy: req.user._id, decision: 'pending' },
    { $set: state, $push: { history: event } },
    { returnDocument: 'after', runValidators: true }
  );
  if (!updated) throw new ExtraHoursError(409, 'This request was already decided or withdrawn. Refresh the list.');
  res.json({ request: await findVisibleRequest(req.params.id, req.user) });
});
