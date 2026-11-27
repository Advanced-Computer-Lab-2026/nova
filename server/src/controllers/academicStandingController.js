import mongoose from 'mongoose';
import AcademicStandingRecord from '../models/AcademicStandingRecord.js';
import AcademicTerm from '../models/AcademicTerm.js';
import Role from '../data/enums/role.enum.js';
import User from '../models/User.js';
import { sendProbationWarningEmail } from '../services/SendGridService.js';

async function deliverProbationWarning(student, secondTermRecord) {
  if (secondTermRecord.warningSentAt) return false;
  const claimed = await AcademicStandingRecord.findOneAndUpdate({ _id: secondTermRecord._id, standing: 'probation', warningSentAt: null, $or: [{ warningClaimedAt: null }, { warningClaimedAt: { $lt: new Date(Date.now() - 5 * 60_000) } }] }, { $set: { warningClaimedAt: new Date() } }, { new: true });
  if (!claimed) return false;
  try {
    await sendProbationWarningEmail({ fullName: student.fullName, email: student.email });
    await AcademicStandingRecord.updateOne({ _id: claimed._id }, { $set: { warningSentAt: new Date() }, $unset: { warningClaimedAt: 1 } });
    return true;
  } catch (error) {
    await AcademicStandingRecord.updateOne({ _id: claimed._id }, { $unset: { warningClaimedAt: 1 } });
    throw error;
  }
}

export async function recordAcademicStanding(req, res, next) {
  try {
    const { studentId, termId, standing } = req.body || {};
    if (typeof studentId !== 'string' || !studentId.trim() || !mongoose.isValidObjectId(termId) || typeof standing !== 'string' || !standing.trim()) {
      return res.status(400).json({ message: 'Student ID, academic term ID, and semester standing are required.' });
    }
    const [student, term] = await Promise.all([
      User.findOne({ 'student.studentId': studentId.trim(), role: Role.ADVISING_STUDENT }).select('fullName email role'),
      AcademicTerm.findById(termId).select('startDate academicYear season')
    ]);
    if (!student) return res.status(404).json({ message: 'Advising student was not found.' });
    if (!term) return res.status(404).json({ message: 'Academic term was not found.' });
    const record = await AcademicStandingRecord.findOneAndUpdate(
      { student: student._id, term: term._id },
      { $set: { standing: standing.trim().toLowerCase() } },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
    let warningSent = false;
    if (record.standing === 'probation') {
      const orderedTerms = await AcademicTerm.find({}).sort({ startDate: 1, _id: 1 }).select('_id startDate').lean();
      const currentIndex = orderedTerms.findIndex(item => String(item._id) === String(term._id));
      const previousTerm = currentIndex > 0 ? orderedTerms[currentIndex - 1] : null;
      if (previousTerm) {
        const previousRecord = await AcademicStandingRecord.findOne({ student: student._id, term: previousTerm._id }).select('standing');
        if (previousRecord?.standing === 'probation') warningSent = await deliverProbationWarning(student, record);
      }
      const nextTerm = currentIndex >= 0 ? orderedTerms[currentIndex + 1] : null;
      if (nextTerm) {
        const nextRecord = await AcademicStandingRecord.findOne({ student: student._id, term: nextTerm._id }).select('standing warningSentAt');
        if (nextRecord?.standing === 'probation') {
          const nextWarningSent = await deliverProbationWarning(student, nextRecord);
          warningSent = warningSent || nextWarningSent;
        }
      }
    }
    return res.status(200).json({ message: warningSent ? 'Semester standing saved and probation warning email sent.' : 'Semester standing saved.', record: { termId: String(term._id), academicYear: term.academicYear, season: term.season, standing: record.standing }, warningSent });
  } catch (error) { return next(error); }
}
