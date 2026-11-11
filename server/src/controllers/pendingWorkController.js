import Role from '../data/enums/role.enum.js';
import StudentSchedule from '../models/StudentSchedule.js';
import MandatoryCourseRemoval from '../models/MandatoryCourseRemoval.js';
import User from '../models/User.js';
import { getWorkflowSummary, pickCurrentSchedule } from '../services/workflowStatusService.js';

export async function getPendingWork(req, res, next) {
  try {
    const [students, schedules, removalRequests] = await Promise.all([
      User.find({ role: { $in: [Role.NORMAL_STUDENT, Role.ADVISING_STUDENT] } })
        .select('fullName email role createdAt updatedAt student.studentId student.studentType student.major student.currentSemester student.assignedAdvisor student.standardScheduleTemplate student.pendingRequestType')
        .populate({ path: 'student.assignedAdvisor', select: 'fullName email' }).lean(),
      StudentSchedule.find({}).sort({ updatedAt: -1 }).populate({ path: 'term', select: 'startDate endDate academicYear season advisingDeadline' }).lean(),
      MandatoryCourseRemoval.find({ status: 'pending' })
        .populate({ path: 'student', select: 'fullName email role student.studentId student.major student.currentSemester student.assignedAdvisor' })
        .populate({ path: 'course', select: 'code name' })
        .lean()
    ]);
    const schedulesByStudent = new Map();
    for (const schedule of schedules) {
      const key = String(schedule.student);
      const list = schedulesByStudent.get(key) || [];
      list.push(schedule);
      schedulesByStudent.set(key, list);
    }
    const pendingRequestsByStudent = new Map();
    for (const request of removalRequests) {
      if (!request.student) continue;
      const key = String(request.student._id);
      const requests = pendingRequestsByStudent.get(key) || [];
      requests.push({
        id: String(request._id),
        type: 'Mandatory-course removal',
        status: 'Pending coordinator decision',
        courseCode: request.course?.code || null,
        courseName: request.course?.name || null,
        submittedAt: request.createdAt
      });
      pendingRequestsByStudent.set(key, requests);
    }
    let work = students.map(student => {
      const schedule = pickCurrentSchedule(schedulesByStudent.get(String(student._id)) || []);
      const summary = getWorkflowSummary({
        student,
        schedule,
        hasAdvisor: Boolean(student.student?.assignedAdvisor)
      });
      const awaitingRequests = pendingRequestsByStudent.get(String(student._id)) || [];
      const assignedAdvisor = student.student?.assignedAdvisor;
      const requestTypes = [...new Set([
        student.student?.pendingRequestType,
        ...awaitingRequests.map(request => request.type),
        ...(schedule?.status === 'ready_for_student_review' ? ['Student review'] : [])
      ].filter(Boolean))];
      return {
        id: String(student._id), studentId: student.student?.studentId || '', fullName: student.fullName,
        email: student.email, studentType: student.role === Role.ADVISING_STUDENT ? 'Advising Student' : 'Normal Student',
        major: student.student?.major || '', currentSemester: student.student?.currentSemester ?? null,
        advisor: assignedAdvisor ? { id: String(assignedAdvisor._id), fullName: assignedAdvisor.fullName, email: assignedAdvisor.email } : null,
        status: awaitingRequests.length ? 'Awaiting Coordinator Decision' : summary.workflowStatus || 'Not Started',
        blockingStep: awaitingRequests.length ? 'Coordinator must review the pending mandatory-course removal request' : summary.blockingStep,
        requestType: student.student?.pendingRequestType || awaitingRequests[0]?.type || (schedule?.status === 'ready_for_student_review' ? 'Student review' : 'Schedule'),
        requestTypes,
        awaitingRequests,
        updatedAt: schedule?.updatedAt || student.updatedAt || student.createdAt,
        term: schedule?.term ? { academicYear: schedule.term.academicYear, season: schedule.term.season, advisingDeadline: schedule.term.advisingDeadline } : null
      };
    });
    const { studentType, requestType, advisor, search } = req.query;
    if (studentType) work = work.filter(item => item.studentType.toLowerCase() === String(studentType).toLowerCase());
    if (requestType) work = work.filter(item => (item.requestTypes.length ? item.requestTypes : ['Schedule']).some(type => type.toLowerCase() === String(requestType).toLowerCase()));
    if (advisor) work = work.filter(item => item.advisor?.id === advisor || item.advisor?.fullName.toLowerCase().includes(String(advisor).toLowerCase()));
    if (search) {
      const term = String(search).toLowerCase();
      work = work.filter(item => [item.studentId, item.fullName, item.email].some(value => String(value).toLowerCase().includes(term)));
    }
    const grouped = (key) => {
      const groups = new Map();
      for (const item of work) {
        const names = key === 'advisor'
          ? [item.advisor?.fullName || 'Unassigned']
          : key === 'requestType'
            ? (item.requestTypes.length ? item.requestTypes : ['Schedule'])
            : [item[key] || 'Unassigned'];
        for (const name of new Set(names)) {
          const group = groups.get(name) || { name, count: 0, pending: 0 };
          group.count += 1;
          if (item.blockingStep) group.pending += 1;
          groups.set(name, group);
        }
      }
      return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name));
    };
    return res.json({
      summary: { totalStudents: work.length, pending: work.filter(item => item.blockingStep).length, awaitingStudentReview: work.filter(item => item.status === 'Ready for Student Review').length, awaitingRequests: work.reduce((total, item) => total + item.awaitingRequests.length, 0) },
      groups: { studentType: grouped('studentType'), requestType: grouped('requestType'), advisor: grouped('advisor') },
      students: work
    });
  } catch (error) { return next(error); }
}
