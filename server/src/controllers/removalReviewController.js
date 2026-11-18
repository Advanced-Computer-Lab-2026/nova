import mongoose from 'mongoose';
import User from '../models/User.js';
import Course from '../models/Course.js';
import MandatoryCourseRemoval from '../models/MandatoryCourseRemoval.js';
import { decideRemoval, parseReviewFilters, reviewError } from '../services/removalReviewService.js';

const population = [
  { path: 'student', select: 'fullName email student.studentId' },
  { path: 'course', select: 'code name creditHours' },
  { path: 'requestedBy', select: 'fullName email' },
  { path: 'reviewedBy', select: 'fullName email' }
];
const handle = (error, res, next) => error.status ? res.status(error.status).json({ message: error.message }) : next(error);
export async function listRemovalRequests(req, res, next) {
  try {
    const filters = parseReviewFilters(req.query);
    const query = {};
    if (filters.status) query.status = filters.status;
    if (filters.advisor) query.requestedBy = filters.advisor;
    // Date inputs are calendar days in Cairo; using the named zone also handles DST.
    const cairoDay = date => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
    function boundary(value, end = false) {
      const midnight = Date.parse(`${value}T00:00:00Z`);
      let start = midnight - 12 * 3600000;
      while (cairoDay(new Date(start)) < value) start += 3600000;
      if (end) { const next = new Date(midnight + 86400000).toISOString().slice(0, 10); return boundary(next); }
      return new Date(start);
    }
    if (filters.from || filters.to) query.createdAt = { ...(filters.from ? { $gte: boundary(filters.from) } : {}), ...(filters.to ? { $lt: boundary(filters.to, true) } : {}) };
    if (filters.search) {
      const escaped = filters.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(escaped, 'i');
      const [students, advisors, courses] = await Promise.all([
        User.find({ 'student.studentId': regex }).distinct('_id'),
        User.find({ role: 'advisor', $or: [{ fullName: regex }, { email: regex }] }).distinct('_id'),
        Course.find({ code: regex }).distinct('_id')
      ]);
      query.$or = [{ student: { $in: students } }, { requestedBy: { $in: advisors } }, { course: { $in: courses } }];
    }
    const [requests, total, advisorIds] = await Promise.all([
      MandatoryCourseRemoval.find(query).sort({ createdAt: -1, _id: -1 }).skip((filters.page - 1) * 25).limit(25).populate(population).lean(),
      MandatoryCourseRemoval.countDocuments(query),
      MandatoryCourseRemoval.distinct('requestedBy')
    ]);
    const advisors = await User.find({ _id: { $in: advisorIds } }).select('fullName email').sort({ fullName: 1 }).lean();
    res.json({ requests, total, page: filters.page, pages: Math.max(1, Math.ceil(total / 25)), advisors });
  } catch (error) { handle(error, res, next); }
}
export async function getRemovalRequest(req, res, next) {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) throw reviewError(400, 'Invalid request ID.');
    const request = await MandatoryCourseRemoval.findById(req.params.id).populate(population).lean();
    if (!request) throw reviewError(404, 'Removal request not found.');
    res.json({ request });
  } catch (error) { handle(error, res, next); }
}
export async function reviewRemovalRequest(req, res, next) {
  try { res.json(await decideRemoval({ id: req.params.id, actorId: req.user._id, body: req.body })); }
  catch (error) { handle(error, res, next); }
}
