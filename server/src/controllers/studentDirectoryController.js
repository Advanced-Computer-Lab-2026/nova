import Role from '../data/enums/role.enum.js';
import AdvisorAssignment from '../models/AdvisorAssignment.js';
import StudentSchedule from '../models/StudentSchedule.js';
import User from '../models/User.js';
// Imported so the model used by populate() below is registered with mongoose.
import '../models/AcademicTerm.js';
import { parseStudentFilters, StudentFilterError } from '../services/studentFilters.js';
import { getWorkflowSummary, pickCurrentSchedule } from '../services/workflowStatusService.js';

const studentTypeLabels = {
  [Role.NORMAL_STUDENT]: 'Normal Student',
  [Role.ADVISING_STUDENT]: 'Advising Student'
};

// Groups loaded schedules by the student they belong to.
function groupByStudent(schedules) {
  const byStudent = new Map();
  schedules.forEach((schedule) => {
    const key = String(schedule.student);
    byStudent.set(key, [...(byStudent.get(key) ?? []), schedule]);
  });
  return byStudent;
}

// Req 6: a Coordinator or Administrator views every GUC student (normal and advising)
// and their current scheduling workflow status.
// Req 7: ?search= narrows the list by student ID, full name or GUC email.
export async function getStudents(req, res, next) {
  try {
    const { dbQuery } = parseStudentFilters(req.query);

    const students = await User.find(dbQuery)
      .select('fullName email role isActive student createdAt')
      .populate('student.assignedAdvisor', 'fullName email')
      .sort({ fullName: 1 })
      .lean();

    const studentIds = students.map((student) => student._id);

    const [schedules, latestAssignments] = await Promise.all([
      StudentSchedule.find({ student: { $in: studentIds } })
        .select('student term status updatedAt')
        .populate('term', 'startDate endDate')
        .lean(),
      AdvisorAssignment.aggregate([
        { $match: { student: { $in: studentIds } } },
        { $group: { _id: '$student', latestAssignedAt: { $max: '$assignedAt' } } }
      ])
    ]);

    const schedulesByStudent = groupByStudent(schedules);
    const latestAssignmentByStudent = new Map(
      latestAssignments.map((item) => [String(item._id), item.latestAssignedAt])
    );

    const rows = students.map((student) => {
      const key = String(student._id);
      const profile = student.student ?? {};
      // "When applicable": only advising students have an assigned advisor.
      const advisor = student.role === Role.ADVISING_STUDENT ? profile.assignedAdvisor : null;

      return {
        id: student._id,
        fullName: student.fullName,
        email: student.email,
        studentId: profile.studentId ?? null,
        studentType: studentTypeLabels[student.role],
        major: profile.major ?? null,
        currentSemester: profile.currentSemester ?? null,
        academicStanding: profile.academicStanding ?? null,
        isActive: student.isActive,
        assignedAdvisor: advisor
          ? { id: advisor._id, fullName: advisor.fullName, email: advisor.email }
          : null,
        ...getWorkflowSummary({
          student,
          schedule: pickCurrentSchedule(schedulesByStudent.get(key)),
          hasAdvisor: Boolean(advisor),
          latestAssignmentAt: latestAssignmentByStudent.get(key)
        })
      };
    });

    // Req 8: workflow status and blocking step are calculated, not stored, so filters on
    // them will be applied to these rows rather than in the database query.

    return res.status(200).json({ count: rows.length, students: rows });
  } catch (error) {
    if (error instanceof StudentFilterError) {
      return res.status(error.statusCode).json({ message: error.message });
    }

    return next(error);
  }
}
