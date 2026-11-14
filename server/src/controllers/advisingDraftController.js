import AcademicTerm from '../models/AcademicTerm.js';
import StudentSchedule from '../models/StudentSchedule.js';
import User from '../models/User.js';
import { advisingStudentQuery } from '../services/advisingStudentLookup.js';

// Use the same advising term selection as the preferences screen.
export async function createAdvisingDraft(req, res, next) {
  try {
    const query = advisingStudentQuery(String(req.params.studentId || '').trim());
    if (!query) return res.status(400).json({ message: 'Invalid student identifier.' });
    const student = await User.findOne(query).select('_id');
    if (!student) return res.status(404).json({ message: 'Advising student not found.' });
    const term = await AcademicTerm.findOne({ advisingDeadline: { $gte: new Date() } }).sort({ advisingDeadline: 1 })
      || await AcademicTerm.findOne().sort({ startDate: -1 });
    if (!term) return res.status(409).json({ message: 'No academic term is available.' });
    const existing = await StudentSchedule.findOne({ student: student._id, term: term._id });
    if (existing) return res.status(409).json({ message: 'A schedule already exists for this student and term.' });
    const schedule = await StudentSchedule.create({ student: student._id, term: term._id, status: 'draft', courses: [] });
    return res.status(201).json({ message: 'Draft schedule created.', schedule: { id: schedule._id, status: schedule.status, term: { id: term._id, season: term.season, academicYear: term.academicYear } } });
  } catch (error) {
    if (error.code === 11000) return res.status(409).json({ message: 'A schedule already exists for this student and term.' });
    return next(error);
  }
}
