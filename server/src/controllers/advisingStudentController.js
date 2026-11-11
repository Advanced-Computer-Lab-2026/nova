import User from '../models/User.js';
import Role from '../data/enums/role.enum.js';
import AcademicRecord from '../models/AcademicRecord.js';
import MandatoryCourseRemoval from '../models/MandatoryCourseRemoval.js';
import { advisingStudentQuery } from '../services/advisingStudentLookup.js';
import { buildMandatoryCourseCandidates } from '../services/mandatoryCourseCandidates.js';

function getAuthenticatedUserId(user) {
  return user?._id || user?.id;
}

export async function getAssignedAdvisor(req, res, next) {
  try {
    const student = await User.findById(getAuthenticatedUserId(req.user))
      .populate({
        path: 'student.assignedAdvisor',
        select: 'fullName email role isActive isInAdvisingSystem'
      });

    if (!student) {
      return res.status(404).json({ message: 'Student account was not found.' });
    }

    const advisor = student.student?.assignedAdvisor;

    if (!advisor) {
      return res.status(404).json({ message: 'No advisor is currently assigned to this student.' });
    }

    return res.status(200).json({
      advisor: {
        id: advisor.id,
        fullName: advisor.fullName,
        email: advisor.email
      }
    });
  } catch (error) {
    return next(error);
  }
}

// Req 61: failed and unattended courses are mandatory candidates until an approved removal applies.
// Exclude courses with an approved mandatory-course removal before returning candidates.
export async function getMandatoryCourseCandidates(req, res, next) {
  try {
    const query = advisingStudentQuery(String(req.params.id ?? '').trim());
    if (!query) return res.status(400).json({ message: 'Use the student account ID or advising student ID.' });

    const student = await User.findOne(query).select('_id fullName email role student.assignedAdvisor').lean();
    if (!student) return res.status(404).json({ message: 'Advising student not found.' });
    if (req.user.role === Role.ADVISOR && String(student.student?.assignedAdvisor || '') !== String(getAuthenticatedUserId(req.user))) {
      return res.status(403).json({ message: 'Advisors may view mandatory-course candidates for their assigned students only.' });
    }

    const [records, approvedRemovals] = await Promise.all([
      AcademicRecord.find({ student: student._id })
        .populate('courses.course', 'code name creditHours')
        .lean(),
      MandatoryCourseRemoval.find({ student: student._id, status: 'approved' }).distinct('course')
    ]);
    const candidates = buildMandatoryCourseCandidates(records, new Set(approvedRemovals.map(String)));

    return res.status(200).json({ student: { id: String(student._id), fullName: student.fullName, email: student.email }, candidates });
  } catch (error) {
    return next(error);
  }
}
