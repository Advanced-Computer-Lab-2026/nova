import User from '../models/User.js';
import Role from '../data/enums/role.enum.js';
import AcademicRecord from '../models/AcademicRecord.js';
import MandatoryCourseRemoval from '../models/MandatoryCourseRemoval.js';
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

export async function getMandatoryCourseCandidates(req, res, next) {
  try {
    const { studentId } = req.params;
    const viewer = req.user;
    if (![Role.ADVISOR, Role.COORDINATOR].includes(viewer.role)) {
      return res.status(403).json({ message: 'Advisor or Coordinator access is required.' });
    }

    // Accept either the Mongo account id used by internal links or the
    // university student id that advisors can look up from a student record.
    const studentFilter = /^[a-f\d]{24}$/i.test(studentId)
      ? { $or: [{ _id: studentId }, { 'student.studentId': studentId }] }
      : { 'student.studentId': studentId };
    const student = await User.findOne(studentFilter).select('fullName email role student.studentId student.assignedAdvisor');
    if (!student || student.role !== Role.ADVISING_STUDENT) {
      return res.status(404).json({ message: 'Advising student was not found.' });
    }
    if (viewer.role === Role.ADVISOR && String(student.student?.assignedAdvisor || '') !== String(getAuthenticatedUserId(viewer))) {
      return res.status(403).json({ message: 'Advisors may view mandatory-course candidates for their assigned students only.' });
    }
    const records = await AcademicRecord.find({ student: student._id })
      .select('academicYear courses')
      .populate({ path: 'courses.course', select: 'code name creditHours courseType' })
      .lean();
    const approvedRemovals = await MandatoryCourseRemoval.find({
      student: student._id,
      status: 'approved'
    }).select('course').lean();
    const removedCourseIds = new Set(approvedRemovals.map(removal => String(removal.course)));
    const candidates = buildMandatoryCourseCandidates(records, removedCourseIds);

    return res.status(200).json({
      student: { id: student._id, fullName: student.fullName, email: student.email },
      candidates
    });
  } catch (error) {
    return next(error);
  }
}
