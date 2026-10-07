import Role from '../data/enums/role.enum.js';
import AdvisorAssignment from '../models/AdvisorAssignment.js';
import StudentSchedule from '../models/StudentSchedule.js';
import User from '../models/User.js';
// Imported so the model used by populate() below is registered with mongoose.
import '../models/AcademicTerm.js';
import { studentRoles } from '../services/scheduleViewService.js';
import {
  matchesCalculatedFilters,
  NONE,
  parseStudentFilters,
  StudentFilterError
} from '../services/studentFilters.js';
import {
  BlockingStep,
  getWorkflowSummary,
  pickCurrentSchedule,
  WorkflowStatus
} from '../services/workflowStatusService.js';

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
// Req 8: the filters in services/studentFilters.js can be combined with the search.
export async function getStudents(req, res, next) {
  try {
    const { dbQuery, calculatedFilters } = parseStudentFilters(req.query);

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

    // Req 8: workflow status and blocking step are calculated, not stored, so they are
    // filtered here on the built rows. Each row is calculated from that student's own data,
    // so this gives the same result as filtering the full list.
    const matchingRows = rows.filter((row) => matchesCalculatedFilters(row, calculatedFilters));

    return res.status(200).json({ count: matchingRows.length, students: matchingRows });
  } catch (error) {
    if (error instanceof StudentFilterError) {
      return res.status(error.statusCode).json({ message: error.message });
    }

    return next(error);
  }
}

// Sorted distinct values of a stored student field, without empty values.
async function distinctStudentValues(field) {
  const values = await User.distinct(field, { role: { $in: studentRoles } });
  return values
    .filter((value) => value !== null && value !== undefined && value !== '')
    .sort((a, b) => (typeof a === 'number' ? a - b : String(a).localeCompare(String(b))));
}

// Req 8: the choices for each filter dropdown. "value" is what to send back as the query
// parameter; NONE ("none") selects students where that field is "—".
export async function getStudentFilterOptions(req, res, next) {
  try {
    const [advisors, majors, semesters, academicStandings] = await Promise.all([
      User.find({ role: Role.ADVISOR }).select('fullName email').sort({ fullName: 1 }).lean(),
      distinctStudentValues('student.major'),
      distinctStudentValues('student.currentSemester'),
      distinctStudentValues('student.academicStanding')
    ]);

    return res.status(200).json({
      none: NONE,
      studentTypes: studentRoles.map((role) => ({ value: role, label: studentTypeLabels[role] })),
      advisors: advisors.map((advisor) => ({
        id: advisor._id,
        fullName: advisor.fullName,
        email: advisor.email
      })),
      majors,
      semesters,
      academicStandings,
      workflowStatuses: Object.values(WorkflowStatus),
      blockingSteps: Object.values(BlockingStep),
      accountStatuses: [
        { value: 'active', label: 'Active' },
        { value: 'inactive', label: 'Inactive' }
      ]
    });
  } catch (error) {
    return next(error);
  }
}
