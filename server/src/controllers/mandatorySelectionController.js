import mongoose from 'mongoose';
import User from '../models/User.js';
import AcademicRecord from '../models/AcademicRecord.js';
import CourseOffering from '../models/CourseOffering.js';
import StudentSchedule from '../models/StudentSchedule.js';
import MandatoryCourseRemoval from '../models/MandatoryCourseRemoval.js';
import { advisingStudentQuery } from '../services/advisingStudentLookup.js';
import { calculateAllowance } from '../services/advisingOverviewService.js';
import { buildMandatoryCourseCandidates } from '../services/mandatoryCourseCandidates.js';
import { validateMandatorySelection, validateRemovalReason } from '../services/mandatorySelectionService.js';

import { calculateScheduleCreditHours, getActivatedExtraHours } from '../services/scheduleCreditHoursService.js';

async function draftLimit(student, term) {
  const extra = await getActivatedExtraHours(student._id, term);
  return calculateScheduleCreditHours({ student, courses: [], extra }).limit;
}

const fail = (status, message) => Object.assign(new Error(message), { status });
const handle = (error, res, next) => error.status ? res.status(error.status).json({ message: error.message }) : next(error);

async function context(req) {
  const query = advisingStudentQuery(String(req.params.id ?? '').trim());
  if (!query) throw fail(400, 'Invalid advising student identifier.');
  const student = await User.findOne(query).lean();
  if (!student) throw fail(404, 'Advising student not found.');
  if (req.user.role === 'advisor' && String(student.student?.assignedAdvisor) !== String(req.user._id)) throw fail(403, 'Advisors may work only with their assigned students.');
  const [records, removals] = await Promise.all([
    AcademicRecord.find({ student: student._id }).populate('courses.course', 'code name creditHours courseType').lean(),
    MandatoryCourseRemoval.find({ student: student._id }).lean()
  ]);
  const candidates = buildMandatoryCourseCandidates(records, new Set(removals.filter(r => r.status === 'approved').map(r => String(r.course))));
  return { student, candidates, removals };
}

export async function getMandatorySelection(req, res, next) {
  try {
    const { student, candidates, removals } = await context(req);
    const drafts = await StudentSchedule.find({ student: student._id, status: 'draft' }).populate('term', 'academicYear season startDate').populate('courses.course', 'creditHours').lean();
    drafts.sort((a, b) => new Date(b.term?.startDate ?? 0) - new Date(a.term?.startDate ?? 0));
    const offerings = await CourseOffering.find({ term: { $in: drafts.map(d => d.term?._id).filter(Boolean) }, isPublished: true }).select('course term').lean();
    const limits = await Promise.all(drafts.map(d => draftLimit(student, d.term?._id)));
    res.json({
      allowance: calculateAllowance(student), canRequestRemoval: req.user.role === 'advisor',
      drafts: drafts.map((d, index) => ({ id: d._id, limit: limits[index], term: `${d.term?.season ?? ''} ${d.term?.academicYear ?? ''}`, courseIds: d.courses.map(c => String(c.course?._id)), hours: d.courses.reduce((n, c) => n + (c.course?.creditHours ?? 0), 0), availableCourseIds: offerings.filter(o => String(o.term) === String(d.term?._id)).map(o => String(o.course)), bachelorProject: Boolean(d.bachelorProject?.season) })),
      candidates: candidates.map(c => ({ ...c.course, pendingRemoval: removals.some(r => r.status === 'pending' && String(r.course) === String(c.course._id)) }))
    });
  } catch (error) { handle(error, res, next); }
}

export async function selectMandatoryCourses(req, res, next) {
  try {
    const { student, candidates } = await context(req);
    if (!mongoose.isValidObjectId(req.body?.scheduleId)) throw fail(400, 'Select a draft schedule.');
    const schedule = await StudentSchedule.findOne({ _id: req.body.scheduleId, student: student._id, status: 'draft' }).populate('courses.course').lean();
    if (!schedule) throw fail(409, 'The selected schedule is no longer an editable draft.');
    if (typeof student.student?.gpa !== 'number') throw fail(409, 'Record the student GPA before selecting courses.');
    const { additions } = validateMandatorySelection({ selected: req.body.courseIds, candidates: candidates.map(c => c.course), existing: schedule.courses.map(c => c.course), allowance: await draftLimit(student, schedule.term), bachelorProject: Boolean(schedule.bachelorProject?.season) });
    const offerings = await CourseOffering.find({ term: schedule.term, course: { $in: additions.map(c => c._id) }, isPublished: true }).lean();
    if (additions.some(c => !offerings.some(o => String(o.course) === String(c._id)))) throw fail(409, 'Each selected course needs a published offering in the draft term.');
    // Compare the complete course snapshot so another editor's slot/course changes are never overwritten.
    const originalCourses = schedule.courses.map(c => ({ ...c, course: c.course._id }));
    const added = additions.map(c => ({ course: c._id, offering: offerings.find(o => String(o.course) === String(c._id))._id, slots: [], reservedSlots: [] }));
    const result = await StudentSchedule.updateOne({ _id: schedule._id, status: 'draft', updatedAt: schedule.updatedAt }, { $set: { courses: [...originalCourses, ...added] } }, { runValidators: true });
    if (result.modifiedCount !== 1) throw fail(409, 'The draft changed while you were editing. Refresh and try again.');
    res.json({ message: 'Mandatory courses added. Select their lecture, tutorial and lab slots in the schedule.' });
  } catch (error) { handle(error, res, next); }
}

export async function requestMandatoryRemoval(req, res, next) {
  try {
    if (req.user.role !== 'advisor') throw fail(403, 'Only an advisor can submit a mandatory-course removal request.');
    const reason = validateRemovalReason(req.body?.reason);
    const { student, candidates } = await context(req);
    if (!candidates.some(c => String(c.course._id) === req.body?.courseId)) throw fail(409, 'The selected course is no longer mandatory.');
    // The unique pending-request index also protects concurrent submissions.
    const existing = await MandatoryCourseRemoval.findOne({ student: student._id, course: req.body.courseId, status: 'pending' });
    if (existing) throw fail(409, 'A removal request for this course is already pending.');
    const request = await MandatoryCourseRemoval.create({ student: student._id, course: req.body.courseId, requestedBy: req.user._id, reason, status: 'pending' });
    res.status(201).json({ message: 'Removal request submitted. The course remains mandatory until coordinator approval.', requestId: request._id });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'A removal request for this course is already pending.' });
    handle(error, res, next);
  }
}
